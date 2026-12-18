import { describe, it, expect, vi } from 'vitest';

// The production code does `(traverse.default || traverse).default(ast, ...)`
// to handle Vite's CJS interop layer where `traverse` is double-wrapped.
// In vitest's native ESM resolution `traverse.default` is already the
// function, so the second `.default` would be undefined.
// Re-wrap the real export so the double-dereference works in tests.
vi.mock('@babel/traverse', async importOriginal => {
  const mod: any = await importOriginal();
  const traverseFn = mod.default ?? mod;
  return { ...mod, default: { default: traverseFn } };
});

// Allow tests to trigger codegen failure by setting this flag
let __forceCodegenThrow = false;
vi.mock('../../template-transform/src/aotCodegen', async importOriginal => {
  const original: any = await importOriginal();
  return {
    ...original,
    generateDomFactory: (...args: any[]) => {
      if (__forceCodegenThrow) throw new Error('synthetic codegen failure');
      return original.generateDomFactory(...args);
    },
  };
});

import * as babel from '@babel/core';
import pithyBabelPlugin from '../../template-transform/src/babelPlugin/babelPlugin';
import { transformTypeScriptModule } from '../../template-transform/src/transform';
import { parseExpression } from '@babel/parser';
import { transformWithEsbuild } from 'vite';
import { parseFragment } from 'parse5';
import { parsePithyFile } from '../../compiler/src/parse/parsePithyFile';
import { compileToModule } from '../../compiler/src/transform/compileToModule';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Run the Babel plugin with AOT enabled and return the transformed code.
 */
function transformAot(
  code: string,
  opts: { aot?: boolean; strictAot?: boolean; filename?: string } = {}
): string {
  const result = transformTypeScriptModule(code, {
    filename: opts.filename ?? '/test/component.ts',
    plugins: [
      () =>
        pithyBabelPlugin({
          aot: opts.aot ?? true,
          strictAot: opts.strictAot,
          filename: opts.filename ?? '/test/component.ts',
        }),
    ],
    configFile: false,
  });
  return result?.code ?? code;
}

/**
 * Run the Babel plugin WITHOUT AOT (original behavior) for comparison.
 */
function transformNoAot(code: string): string {
  return transformAot(code, { aot: false });
}

// ─── Config plumbing ──────────────────────────────────────────────────────────

describe('AOT config', () => {
  it('aot: false produces original non-AOT output', () => {
    const code = `const x = html\`<div>hello</div>\`;`;
    const result = transformNoAot(code);

    // Non-AOT: html(template, contextObject) — should call html() as a regular function
    expect(result).toContain('html(');
    // Should NOT contain factory function declarations
    expect(result).not.toContain('function __f_');
    expect(result).not.toContain('__applyBindings');
  });

  // @codex:example pithy.babel.html-context-plugin
  it('aot: true produces factory function', () => {
    const code = `
      const count = () => 0;
      const x = html\`<div>{{ count() }}</div>\`;
    `;
    const result = transformAot(code);

    // AOT: should contain factory function declaration
    expect(result).toContain('function __f_');
    // Should contain __applyBindings import (template has bindings)
    expect(result).toContain('__applyBindings');
    // Should NOT contain the original html() call
    expect(result).not.toMatch(/\bhtml\s*\(/);
  });
});

// ─── Basic AOT transform ─────────────────────────────────────────────────────

describe('basic AOT transform', () => {
  it('generates factory function and replaces call site', () => {
    const code = `const x = html\`<div>hello</div>\`;`;
    const result = transformAot(code);

    // Should have a factory function
    expect(result).toMatch(/function __f_[a-f0-9_]+\(__ctx\)/);
    // Should have the call site using the factory
    expect(result).toMatch(/const x = __f_[a-f0-9_]+\(\{/);
    // Should create a div element in the factory
    expect(result).toContain("createElement('div')");
  });

  it('generates binding descriptors for directives', () => {
    const code = `
      const count = () => 0;
      const x = html\`<button @click="count()">Click</button>\`;
    `;
    const result = transformAot(code);

    // Should have bindings constant with event descriptor
    expect(result).toMatch(/const __b_[a-f0-9_]+/);
    expect(result).toMatch(/t:\s*'event'/);
    expect(result).toMatch(/event:\s*'click'/);
  });

  it('generates text interpolation bindings', () => {
    const code = `
      const name = () => 'world';
      const x = html\`<p>Hello {{ name() }}</p>\`;
    `;
    const result = transformAot(code);

    expect(result).toMatch(/t:\s*'interp'/);
    expect(result).toContain('name()');
  });

  it('passes context object to factory call', () => {
    const code = `
      const count = () => 0;
      const inc = () => {};
      const x = html\`<button @click="inc()">{{ count() }}</button>\`;
    `;
    const result = transformAot(code);

    // Factory call should include context with used identifiers
    expect(result).toMatch(/__f_[a-f0-9_]+\(\{/);
    expect(result).toContain('count');
    expect(result).toContain('inc');
    expect(result).toContain('__importedIdentifiers');
  });

  it('creates a text node for text-only content', () => {
    const code = `const x = html\`hello world\`;`;
    const result = transformAot(code);

    expect(result).toContain('createTextNode');
    expect(result).toContain('function __f_');
  });
});

// ─── Import injection ─────────────────────────────────────────────────────────

describe('__applyBindings import', () => {
  it('adds import declaration when AOT is used', () => {
    const code = `
      const count = () => 0;
      const x = html\`<div>{{ count() }}</div>\`;
    `;
    const result = transformAot(code);

    expect(result).toContain(
      'import { __applyBindings } from "@pithyjs/core/runtime/applyBindings"'
    );
  });

  it('adds import only once for multiple templates', () => {
    const code = `
      const count = () => 0;
      const a = html\`<div>{{ count() }}</div>\`;
      const b = html\`<span>{{ count() }}</span>\`;
    `;
    const result = transformAot(code);

    const importCount = (
      result.match(/@pithyjs\/core\/runtime\/applyBindings/g) || []
    ).length;
    expect(importCount).toBe(1);
  });

  it('does not add import when aot is false', () => {
    const code = `const x = html\`<div>hello</div>\`;`;
    const result = transformNoAot(code);

    expect(result).not.toContain('@pithyjs/core/runtime/applyBindings');
  });

  it('imports __applyBindings for zero-binding templates', () => {
    const code = `const x = html\`<div>hello</div>\`;`;
    const result = transformAot(code);

    expect(result).toMatch(/return __applyBindings\(f,\s*\[\],\s*__ctx\)/);
    expect(result).toContain(
      'import { __applyBindings } from "@pithyjs/core/runtime/applyBindings"'
    );
  });
});

// ─── Multiple templates ───────────────────────────────────────────────────────

describe('multiple templates per file', () => {
  it('generates separate factories for different templates', () => {
    const code = `
      const a = html\`<div>first</div>\`;
      const b = html\`<span>second</span>\`;
    `;
    const result = transformAot(code);

    // Should have two different factory functions
    const factoryMatches = result.match(/function __f_[a-f0-9_]+/g);
    expect(factoryMatches).not.toBeNull();
    expect(factoryMatches!.length).toBeGreaterThanOrEqual(2);

    // Factory names should be different (different content = different hash)
    const uniqueNames = new Set(factoryMatches);
    expect(uniqueNames.size).toBe(factoryMatches!.length);
  });

  it('disambiguates identical templates with counter suffix', () => {
    const code = `
      const a = html\`<div>same</div>\`;
      const b = html\`<div>same</div>\`;
    `;
    const result = transformAot(code);

    // Should have two factory functions — second gets a _1 suffix
    const factoryMatches = result.match(/function __f_[a-f0-9_]+/g);
    expect(factoryMatches).not.toBeNull();
    expect(factoryMatches!.length).toBeGreaterThanOrEqual(2);

    // Names should be different despite same content
    const uniqueNames = new Set(factoryMatches);
    expect(uniqueNames.size).toBe(factoryMatches!.length);
  });
});

// ─── Hash determinism ─────────────────────────────────────────────────────────

describe('hash determinism', () => {
  it('same template content produces same hash across calls', () => {
    const code = `const x = html\`<div>stable</div>\`;`;

    const result1 = transformAot(code);
    const result2 = transformAot(code);

    // Extract factory names
    const name1 = result1.match(/function (__f_[a-f0-9_]+)/)?.[1];
    const name2 = result2.match(/function (__f_[a-f0-9_]+)/)?.[1];

    expect(name1).toBeDefined();
    expect(name1).toBe(name2);
  });

  it('different content produces different hashes', () => {
    const code1 = `const x = html\`<div>alpha</div>\`;`;
    const code2 = `const x = html\`<div>beta</div>\`;`;

    const result1 = transformAot(code1);
    const result2 = transformAot(code2);

    const name1 = result1.match(/function (__f_[a-f0-9_]+)/)?.[1];
    const name2 = result2.match(/function (__f_[a-f0-9_]+)/)?.[1];

    expect(name1).toBeDefined();
    expect(name2).toBeDefined();
    expect(name1).not.toBe(name2);
  });
});

// ─── Scope ID generation ──────────────────────────────────────────────────────

describe('scope ID', () => {
  it('generates data-scope attribute from filename', () => {
    const code = `const x = html\`<div>hello</div>\`;`;
    const result = transformAot(code, {
      filename: '/project/src/components/counter.ts',
    });

    // Should contain data-scope-pithy-XXXXXX attribute
    expect(result).toMatch(/data-scope-pithy-[A-Za-z0-9_-]+/);
  });

  it('different filenames produce different scope IDs', () => {
    const code = `const x = html\`<div>hello</div>\`;`;

    const result1 = transformAot(code, { filename: '/a/b/file1.ts' });
    const result2 = transformAot(code, { filename: '/c/d/file2.ts' });

    const scope1 = result1.match(/data-scope-(pithy-[A-Za-z0-9_-]+)/)?.[1];
    const scope2 = result2.match(/data-scope-(pithy-[A-Za-z0-9_-]+)/)?.[1];

    expect(scope1).toBeDefined();
    expect(scope2).toBeDefined();
    expect(scope1).not.toBe(scope2);
  });
});

// ─── Template expression fallback ─────────────────────────────────────────────

describe('template literal expressions', () => {
  it('falls back to non-AOT path when ${expr} is used', () => {
    // Note: This template uses ${} which is JS template syntax, not PithyJS {{ }}
    const code = 'const name = "world"; const x = html`<div>${name}</div>`;';
    const result = transformAot(code);

    // Should fall through to non-AOT path (html function call, not factory)
    expect(result).toContain('html(');
    // Should NOT have factory
    expect(result).not.toContain('function __f_');
  });
});

// ─── Empty template ───────────────────────────────────────────────────────────

describe('empty template', () => {
  // Left as a bare `html` tag, it would need the runtime compiler, which a
  // production build does not load. The call form `html('')` already compiles.
  it('compiles an empty template to an empty factory', () => {
    const result = transformAot('const x = html``;');
    expect(result).toContain('function __f_');
    expect(result).toContain('__applyBindings(f, [], __ctx)');
    expect(result).not.toMatch(/\bhtml\s*[`(]/);
  });

  it('compiles a whitespace-only template to an empty factory', () => {
    const result = transformAot('const x = html`   `;');
    expect(result).toContain('__applyBindings(f, [], __ctx)');
    expect(result).not.toMatch(/\bhtml\s*[`(]/);
  });
});

// ─── Structural directives ────────────────────────────────────────────────────

describe('structural directives', () => {
  it('generates sub-factories for @if/@else', () => {
    const code = `
      const show = () => true;
      const x = html\`
        <div @if="show()">Visible</div>
        <div @else>Hidden</div>
      \`;
    `;
    const result = transformAot(code);

    // Should have the main factory + sub-factories for if branches
    expect(result).toMatch(/t:\s*'if'/);
    // Sub-factory names contain _if_
    expect(result).toMatch(/__f_[a-f0-9_]+_if_/);
    // Comment placeholder for the if chain
    expect(result).toContain('createComment');
  });

  it('generates sub-factory for @for', () => {
    const code = `
      const items = () => [];
      const x = html\`<li @for="item of items()">{{ item }}</li>\`;
    `;
    const result = transformAot(code);

    expect(result).toMatch(/t:\s*'for'/);
    expect(result).toMatch(/__f_[a-f0-9_]+_for_/);
  });

  it.each([true, false])(
    'leaves the loop variable out of the context when the @for element reads it (aot: %s)',
    aot => {
      const code = `
        const items = () => [];
        const sel = () => '';
        const pick = () => {};
        const extra = 'on';
        const x = html\`<li @for="x of items()" [title]="x()" [class.on]="x() === sel()" @click="pick(x())" [classes]="{ [extra]: true }">{{ x() }}</li>\`;
      `;
      const result = transformAot(code, { aot });
      const ctx = result.match(
        /\(\s*(?:`[^`]*`,\s*)?\{([^}]*)__importedIdentifiers/
      )?.[1];

      expect(
        ctx
          ?.split(',')
          .map(s => s.trim())
          .filter(Boolean)
          .sort()
      ).toEqual(['extra', 'items', 'pick', 'sel']);
    }
  );

  it('generates sub-factories for @switch/@case', () => {
    const code = `
      const mode = () => 'a';
      const x = html\`
        <div @switch="mode()">
          <span @case="'a'">Alpha</span>
          <span @case="'b'">Beta</span>
          <span @default>Default</span>
        </div>
      \`;
    `;
    const result = transformAot(code);

    expect(result).toMatch(/t:\s*'switch'/);
    expect(result).toMatch(/__f_[a-f0-9_]+_sw_/);
  });
});

// ─── Component descriptors ────────────────────────────────────────────────────

describe('component descriptors', () => {
  it('generates component descriptor for imported components', () => {
    const code = `
      import Counter from './Counter';
      const x = html\`<Counter count="0" />\`;
    `;
    const result = transformAot(code);

    // Should have a component descriptor
    expect(result).toMatch(/t:\s*'comp'/);
    expect(result).toMatch(/tag:\s*'Counter'/);
  });
});

// ─── Factory code placement ───────────────────────────────────────────────────

describe('code placement', () => {
  it('places factory declarations after imports', () => {
    const code = `
      import { signal } from '@pithyjs/signals';
      const count = signal(0);
      const x = html\`<div>{{ count() }}</div>\`;
    `;
    const result = transformAot(code);

    // Find positions of key elements
    const importPos = result.indexOf('import {');
    const factoryPos = result.indexOf('function __f_');
    const callPos = result.indexOf('__f_');

    // Import should come first
    expect(importPos).toBeLessThan(factoryPos);
    // Factory declaration should come before the call site
    expect(factoryPos).toBeLessThan(
      result.indexOf('__f_', result.indexOf('const x ='))
    );
  });
});

// ─── data-pid attributes ──────────────────────────────────────────────────────

describe('data-pid attributes', () => {
  it('sets data-pid on elements', () => {
    const code = `const x = html\`<div><p>text</p></div>\`;`;
    const result = transformAot(code);

    expect(result).toContain('data-pid');
  });
});

// ─── Warning / error logging paths ───────────────────────────────────────────

describe('warning and error logging', () => {
  it('warns when ${expr} template falls back to non-AOT', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const code = 'const name = "world"; const x = html`<div>${name}</div>`;';
      transformAot(code, { filename: '/src/MyComp.ts' });

      // The warning is a single concatenated string
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('${expr}'));
      // Should include filename in the warning
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('/src/MyComp.ts')
      );
      // Should include jit-fallback tag
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('jit-fallback')
      );
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('falls back to runtime when codegen throws', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    __forceCodegenThrow = true;

    try {
      const code = `const x = html\`<div>hello</div>\`;`;
      const result = transformAot(code);

      // Should fall back to non-AOT (html() call)
      expect(result).toContain('html(');
      expect(result).not.toContain('function __f_');
      // Should warn about the failure
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringMatching(
          /^\[pithy:aot:jit-fallback\] Codegen failed.*loadJITCompiler\(\)/
        )
      );
    } finally {
      __forceCodegenThrow = false;
      warnSpy.mockRestore();
    }
  });

  it.each([
    [
      'tagged',
      `import { html } from '@pithyjs/core'; const x = html\`<div>hello</div>\`;`,
    ],
    [
      'call',
      `import { html } from '@pithyjs/core'; const x = html('<div>hello</div>', {});`,
    ],
  ])('fails a strictAot build when codegen throws (%s form)', (_form, code) => {
    __forceCodegenThrow = true;
    try {
      expect(() => transformAot(code, { strictAot: true })).toThrow(
        /jit-fallback.*Codegen failed/
      );
    } finally {
      __forceCodegenThrow = false;
    }
  });

  it('compiles a call whose template comments out a component tag', () => {
    const code = `import { html } from '@pithyjs/core'; const x = html('<div><!-- <Card /> --><p>x</p></div>', {});`;
    const result = transformAot(code, { strictAot: true });
    expect(result).not.toContain('html(');
  });
});

describe('component attribute meant as a string (BUG-037)', () => {
  const componentScopes = {
    For: {
      vars: ['item', 'index', 'count', 'first', 'last', 'even', 'odd'],
      aliases: { as: 'item', indexAs: 'index' },
    },
  };

  const warningsFor = (template: string, prelude = ''): string[] => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      babel.transformSync(
        `import { html } from '@pithyjs/core'; import { For, Heading, Text } from '@pithyjs/ui-kit'; ${prelude} ${template && `const x = html\`${template}\`;`}`,
        {
          filename: '/test/component.ts',
          plugins: [
            () =>
              pithyBabelPlugin({
                aot: true,
                filename: '/test/component.ts',
                componentScopes,
              }),
          ],
          parserOpts: { sourceType: 'module', plugins: ['typescript'] },
          configFile: false,
        }
      );
      return warnSpy.mock.calls
        .map(args => args.map(String).join(' '))
        .filter(m => m.startsWith('[pithy] <'));
    } finally {
      warnSpy.mockRestore();
    }
  };

  it('warns when a bare word parses to names with no binding', () => {
    const [warning, ...rest] = warningsFor(
      '<Heading id="pg-xray-title" level="2"></Heading>'
    );
    expect(rest).toEqual([]);
    expect(warning).toContain('<Heading id="pg-xray-title">');
    expect(warning).toContain('`pg`, `xray`, `title`');
    expect(warning).toContain(`quote it: id="'pg-xray-title'"`);
    expect(warning).toMatch(/\(\/test\/component\.ts:1:\d+\)$/);
  });

  it('warns when a word would bind a browser global', () => {
    const [warning] = warningsFor('<Text title="status"></Text>');
    expect(warning).toContain('reads `status`, which has no binding');
  });

  it('warns on a file name and on a comma phrase', () => {
    const [file] = warningsFor('<Text alt="logo.png"></Text>');
    expect(file).toContain('reads `logo`');
    expect(file).toContain(`quote it: alt="'logo.png'"`);

    const [phrase] = warningsFor('<Text title="Hello, world"></Text>');
    expect(phrase).toContain('reads `Hello`, `world`');
  });

  it('names the dropped attribute when the value does not parse', () => {
    const warnings = warningsFor(
      '<Text aria-label="Copy install command"></Text>'
    );
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('Failed to parse expression');
    expect(warnings[0]).toContain(
      `quote it: aria-label="'Copy install command'"`
    );
  });

  it.each([
    ['an apostrophe', `<Text title="Don't"></Text>`],
    ['quotes', '<Text alt="it\'s &quot;x&quot; y"></Text>'],
    ['a newline', '<Text alt="line one\nline two"></Text>'],
    ['a backslash and a backtick', '<Text alt="a\\\\b \\` c"></Text>'],
    ['an ampersand', '<Text title="A &amp;copy B"></Text>'],
    ['an escaped character reference', '<Text title="&amp;#39 x"></Text>'],
  ])(
    'suggests a quoted form that stops the warning and keeps the value (%s)',
    (_case, tag) => {
      const attrValue = (templateSource: string): string => {
        const literal = parseExpression(`\`${templateSource}\``);
        if (literal.type !== 'TemplateLiteral') throw new Error(literal.type);
        const cooked = literal.quasis[0].value.cooked ?? '';
        const [el] = parseFragment(cooked).childNodes as unknown as {
          attrs: { value: string }[];
        }[];
        return el.attrs[0].value;
      };

      const [warning] = warningsFor(tag);
      const suggestion = /quote it: ([\w-]+=".*")\. \(/s.exec(warning)?.[1];
      expect(suggestion).toBeDefined();
      const pasted = `<Text ${suggestion}></Text>`;
      expect(warningsFor(pasted)).toEqual([]);
      const evaluated = parseExpression(attrValue(pasted));
      expect(evaluated.type).toBe('StringLiteral');
      expect((evaluated as { value: string }).value).toBe(attrValue(tag));
    }
  );

  it('warns on path-shaped strings and on words that name a browser global', () => {
    for (const tag of [
      '<Text src="images/logo.png"></Text>',
      '<Text icon="icons/close"></Text>',
      '<Text title="new item"></Text>',
      '<Text title="typeof thing"></Text>',
      '<Text icon="close.png"></Text>',
      '<Text alt="name.first"></Text>',
      '<Text id="tab-1"></Text>',
      '<Text id="pg-404-title"></Text>',
    ]) {
      expect(warningsFor(tag), tag).toHaveLength(1);
    }
  });

  it.each([
    ['a non-null assertion', 'Hello!'],
    ['a comma phrase ending in !', 'Hello, world!'],
    ['an as assertion', 'Read as text'],
    ['a satisfies expression', 'fits satisfies all'],
  ])(
    'reports a value only TypeScript parses as not parsing (%s)',
    (_case, value) => {
      const warnings = warningsFor(`<Text title="${value}"></Text>`);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain('does not parse');
      expect(warnings[0]).toContain(`quote it: title="'${value}'"`);
    }
  );

  it('gives no quote advice for broken code, and names the parse error', () => {
    const [warning] = warningsFor(
      '<Text onclick="() => go(z"></Text>',
      'const go = (v: unknown) => v; const z = 1;'
    );
    expect(warning).toContain('Unexpected token');
    expect(warning).not.toContain('quote it');
  });

  it('points {{ }} in a component attribute at the bare expression', () => {
    const warnings = warningsFor('<Text title="{{ v() }}"></Text>');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('`{{ }}` is not interpolated');
    expect(warnings[0]).not.toContain('quote it');
  });

  it.each(['{{ v()', '{{ }}', '{{', '{{ }} {{ }}', '{{ }} tail }}'])(
    'still reports a malformed interpolation %s on a component prop',
    value => {
      expect(warningsFor(`<Text title="${value}"></Text>`)).toHaveLength(1);
    }
  );

  it('reports an interpolated track on a component tag', () => {
    expect(warningsFor('<Text track="{{ v() }}"></Text>')).toHaveLength(1);
  });

  it('still reports a quoted value with braces that does not parse', () => {
    const warnings = warningsFor(`<Text title="'{{ v() }}' oops"></Text>`);
    expect(warnings.join()).toContain('does not parse');
  });

  it('does not warn on literals, quoted strings and bound names', () => {
    const warnings = warningsFor(
      '<Heading level="3" text="\'T\'" title="label" id="Math.max(n, 1)"></Heading>' +
        '<Text @for="row of rows()" text="row()"></Text>' +
        '<Text onclick="(ev) => go(ev)" text="t"></Text>',
      'const label = "x"; const n = 1; const rows = () => []; const go = () => {}; const t = () => "t";'
    );
    expect(warnings).toEqual([]);
  });

  it('does not warn on an expression that reads a host global or a parameter', () => {
    const warnings = warningsFor(
      '<Text onclick="() => navigator.clipboard.writeText(cmd)" text="document.title"></Text>' +
        '<Text title="location.href" alt="logo.src"></Text>' +
        '<Text onchange="({ target }) => set(target.value)"></Text>' +
        '<Text onclick="(a, b) => set(a + b)"></Text>',
      'const cmd = "x"; const set = (v: unknown) => v; const logo = { src: "" };'
    );
    expect(warnings).toEqual([]);
  });

  it('does not warn on the names a componentScopes component injects', () => {
    const warnings = warningsFor(
      '<For list="rows()"><Text text="item().name"></Text></For>' +
        '<For list="rows()" as="\'fruit\'"><Text text="fruit().name" title="first"></Text></For>',
      'const rows = () => [];'
    );
    expect(warnings).toEqual([]);
  });

  it('does not warn on style, slot, an enum member or a namespace member', () => {
    const warnings = warningsFor(
      '<Text style="color: red" slot="fallback" size="Size.Large" tone="NS.loud"></Text>',
      "enum Size { Large = 'lg' } export namespace NS { export const loud = 1; }"
    );
    expect(warnings).toEqual([]);
  });

  it('does not hoist a name out of slot', () => {
    const code = transformAot(
      "import { html } from '@pithyjs/core'; import { Text } from '@pithyjs/ui-kit'; const y = html`<Text slot=\"fallback\"></Text>`;"
    );
    expect(code).not.toMatch(/\bfallback\s*[,}]/);
  });

  describe('a template that has ${} expressions', () => {
    it('reports a static attribute', () => {
      const warnings = warningsFor(
        '',
        'const v = 1; const y = html`<Text aria-label="Copy it now" alt="status" title="${v}"></Text>`;'
      );
      expect(warnings).toHaveLength(2);
      expect(warnings[0]).toContain('does not parse');
      expect(warnings[1]).toContain('reads `status`');
    });

    it('does not report an attribute whose value or name is built from ${}', () => {
      const warnings = warningsFor(
        '',
        'const v = 1; const y = html`<Text title="a ${v} b" alt="${v}" ${v}="status"></Text>`;'
      );
      expect(warnings).toEqual([]);
    });

    it('logs a parse failure once, and nothing for a bare ${}', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        transformAot(
          'import { html } from \'@pithyjs/core\'; const v = () => {}; const y = html`<div @click="${v}" [title]="${v}">{{ ${v} }}<i @click="foo bar"></i></div>`;'
        );
        const logs = warnSpy.mock.calls
          .map(args => args.map(String).join(' '))
          .filter(m => m.startsWith('[pithy] Failed to parse'));
        expect(logs).toHaveLength(1);
        expect(logs[0]).toContain('foo bar');
        expect(logs[0]).not.toContain('\uE000');
      } finally {
        warnSpy.mockRestore();
      }
    });
  });

  describe('the call form', () => {
    const callWarnings = (
      code: string,
      opts: { aot?: boolean } = {}
    ): string[] => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const filename = '/test/component.ts';
      try {
        babel.transformSync(
          `import { html } from '@pithyjs/core'; import { Text } from '@pithyjs/ui-kit'; ${code}`,
          {
            filename,
            plugins: [
              () => pithyBabelPlugin({ aot: opts.aot ?? true, filename }),
            ],
            parserOpts: { sourceType: 'module', plugins: ['typescript'] },
            configFile: false,
          }
        );
        return warnSpy.mock.calls
          .map(args => args.map(String).join(' '))
          .filter(m => m.startsWith('[pithy] <'));
      } finally {
        warnSpy.mockRestore();
      }
    };
    const set = `__importedIdentifiers: new Set(['Text'])`;

    it.each([[true], [false]])('warns with aot: %s', aot => {
      const warnings = callWarnings(
        `html('<Text as="strong" aria-label="Copy it now"></Text>', { Text, ${set} });`,
        { aot }
      );
      expect(warnings).toHaveLength(2);
      expect(warnings[0]).toContain('reads `strong`');
      expect(warnings[1]).toContain('does not parse');
    });

    it('reads a name from the context, not from the module', () => {
      const warnings = callWarnings(
        `const status = 'a'; const label = 'b'; html('<Text title="status" alt="label" id="Math.PI"></Text>', { Text, label, ${set} });`
      );
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain('reads `status`');
    });

    it('logs nothing of its own for an expression outside a component attribute', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        babel.transformSync(
          `import { html } from '@pithyjs/core'; import { Text } from '@pithyjs/ui-kit'; html('<Text></Text><i @click="foo bar"></i>', { Text, ${set} });`,
          {
            filename: '/test/component.ts',
            plugins: [() => pithyBabelPlugin({ aot: false })],
            parserOpts: { sourceType: 'module', plugins: ['typescript'] },
            configFile: false,
          }
        );
        expect(warnSpy).not.toHaveBeenCalled();
      } finally {
        warnSpy.mockRestore();
      }
    });

    it('suggests a form that pastes into a single-quoted string', () => {
      const [warning] = callWarnings(
        `html('<Text title="Don\\'t stop"></Text>', { Text, ${set} });`
      );
      const suggestion = /quote it: (title=".*")\. \(/.exec(warning)?.[1];
      const pasted = `html('<Text ${suggestion}></Text>', { Text, ${set} });`;
      expect(callWarnings(pasted)).toEqual([]);
    });

    it('suggests a form that pastes into a double-quoted string', () => {
      const [warning] = callWarnings(
        `html("<Text title=\\"Don't stop\\"></Text>", { Text, ${set} });`
      );
      const suggestion = /quote it: (title=.*)\. \(/.exec(warning)?.[1];
      const pasted = `html("<Text ${suggestion}></Text>", { Text, ${set} });`;
      expect(callWarnings(pasted)).toEqual([]);
    });

    it.each([
      ['Object.assign', `Object.assign(ctx, { status: 'ok' });`],
      ['a member write', `ctx.status = 'ok';`],
      ['a call that receives it', 'fill(ctx);'],
    ])('does not check names in a context changed by %s', (_, change) => {
      expect(
        callWarnings(
          `const ctx = { Text, ${set} }; ${change} html('<Text title="status"></Text>', ctx);`
        )
      ).toEqual([]);
    });

    it.each([
      [
        'as',
        `const ctx = { Text, ${set} }; html('<Text title="status"></Text>', ctx as any);`,
      ],
      [
        'a non-null assertion',
        `const ctx = { Text, ${set} }; html('<Text title="status"></Text>', ctx!);`,
      ],
      [
        'a type query',
        `const ctx = { Text, ${set} }; type C = typeof ctx; html('<Text title="status"></Text>', ctx);`,
      ],
    ])('checks names in a context referenced through %s', (_, code) => {
      expect(callWarnings(code)).toHaveLength(1);
    });

    it('does not check names in a context written through a cast', () => {
      expect(
        callWarnings(
          `const ctx = { Text, ${set} }; (ctx as any).status = 'ok'; html('<Text title="status"></Text>', ctx);`
        )
      ).toEqual([]);
    });

    it.each([[true], [false]])(
      'checks names in a later call that shares a context with aot: %s',
      aot => {
        expect(
          callWarnings(
            `const ctx = { Text, ${set} }; html('<p></p>', ctx); html('<Text title="status"></Text>', ctx);`,
            { aot }
          )
        ).toHaveLength(1);
      }
    );

    it('does not check names in a context a local html function receives', () => {
      expect(
        callWarnings(
          `const ctx = { Text, ${set} }; function fill() { const html = (_: string, c: any) => { c.status = 'ok'; }; html('', ctx); } fill(); html('<Text title="status"></Text>', ctx);`
        )
      ).toEqual([]);
    });

    it('checks names in a context only html() calls receive', () => {
      const warnings = callWarnings(
        `const ctx = { Text, ${set} }; html('<Text title="status"></Text>', ctx); html('<p></p>', ctx);`
      );
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain('no entry in the html() context');
    });

    it('does not check names against a context it cannot read', () => {
      const warnings = callWarnings(
        `const extra = {}; html('<Text title="status" aria-label="Copy it now"></Text>', { ...extra, Text, ${set} });`
      );
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain('does not parse');
    });

    it('reports once when the plugin rewrites a tagged template', () => {
      const warnings = callWarnings('html`<Text as="strong"></Text>`;', {
        aot: false,
      });
      expect(warnings).toHaveLength(1);
    });
  });

  describe('a .pithy module through the plugin chain', () => {
    const sfcWarnings = async (
      source: string,
      aot: boolean
    ): Promise<string[]> => {
      const filename = '/test/Widget.pithy';
      const { code } = await transformWithEsbuild(
        compileToModule(parsePithyFile(source), { filename }),
        filename,
        { loader: 'ts', target: 'esnext' }
      );
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        babel.transformSync(code, {
          filename,
          plugins: [() => pithyBabelPlugin({ aot, filename })],
          parserOpts: { sourceType: 'module', plugins: ['typescript'] },
          configFile: false,
        });
        return warnSpy.mock.calls
          .map(args => args.map(String).join(' '))
          .filter(m => m.startsWith('[pithy] <'));
      } finally {
        warnSpy.mockRestore();
      }
    };
    const script = (body = '') =>
      `<script lang="ts">import { Text } from '@pithyjs/ui-kit';\nconst keep = Text;\n${body}</script>`;

    it.each([[true], [false]])(
      'reports a value that does not parse with aot: %s',
      async aot => {
        const warnings = await sfcWarnings(
          `<template><Text title="Don't stop"></Text></template>${script()}`,
          aot
        );
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain(`quote it: title="'Don\\'t stop'"`);
      }
    );

    it.each([
      ['with Props', 'type Props = { status?: string };\n'],
      ['without Props', ''],
    ])(
      'does not check a bare name, since props can supply it (%s)',
      async (_case, body) => {
        expect(
          await sfcWarnings(
            `<template><Text title="status"></Text></template>${script(body)}`,
            true
          )
        ).toEqual([]);
      }
    );
  });

  it.each([
    [
      'before the template',
      'function P() { enum Level { Primary = 1 } return html`<Heading level="Level.Primary"></Heading>`; }',
    ],
    [
      'after the template',
      'function P() { const r = () => html`<Heading level="Level.Primary"></Heading>`; enum Level { Primary = 1 } return r(); }',
    ],
    [
      'in a namespace',
      'namespace N { enum Level { Primary = 1 } export const r = () => html`<Heading level="Level.Primary"></Heading>`; }',
    ],
  ])(
    'does not warn on an enum declared in an enclosing scope (%s)',
    (_case, prelude) => {
      expect(warningsFor('', prelude)).toEqual([]);
    }
  );

  it('warns on an enum declared only in a sibling scope', () => {
    const warnings = warningsFor(
      '',
      'function A() { enum Level { Primary = 1 } return Level; } function B() { return html`<Heading level="Level.Primary"></Heading>`; }'
    );
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('`Level`');
  });

  it('does not warn on a name bound in the enclosing function', () => {
    const warnings = warningsFor(
      '',
      'function C({ t }: { t: string }) { return html`<Text text="t"></Text>`; }'
    );
    expect(warnings).toEqual([]);
  });
});

// ─── Build-time JIT fallback warnings (6.4) ─────────────────────────────────

describe('build-time JIT fallback warnings', () => {
  it('warns when ${expr} template falls back to JIT with actionable message', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const code = 'const name = "world"; const x = html`<div>${name}</div>`;';
      transformAot(code, { filename: '/src/MyComp.ts' });

      // Should suggest refactoring to {{ }} syntax
      const warnCalls = warnSpy.mock.calls.map(c => String(c[0]));
      const jitWarning = warnCalls.find(c => c.includes('${expr}'));
      expect(jitWarning).toBeDefined();
      expect(jitWarning).toContain('{{ expr }}');
      expect(jitWarning).toContain('/src/MyComp.ts');
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('does not warn when aot is disabled', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const code = 'const name = "world"; const x = html`<div>${name}</div>`;';
      transformNoAot(code);

      // No JIT fallback warning when AOT is off
      const warnCalls = warnSpy.mock.calls.map(c => String(c[0]));
      const jitWarning = warnCalls.find(c => c.includes('${expr}'));
      expect(jitWarning).toBeUndefined();
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("includes 'jit-fallback' in the warning tag for programmatic filtering", () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const code = 'const name = "world"; const x = html`<div>${name}</div>`;';
      transformAot(code, { filename: '/src/Test.ts' });

      const warnCalls = warnSpy.mock.calls.map(c => String(c[0]));
      const jitWarning = warnCalls.find(
        c => c.includes('jit-fallback') || c.includes('skipping AOT')
      );
      expect(jitWarning).toBeDefined();
    } finally {
      warnSpy.mockRestore();
    }
  });
});

// ─── Dead html import stripping ──────────────────────────────────────────────

describe('dead html import stripping', () => {
  it('strips html import when all templates are AOT-compiled', () => {
    const code = `
      import { html } from '@pithyjs/core';
      const x = html\`<div>hello</div>\`;
    `;
    const result = transformAot(code);

    // html import should be removed — all templates were AOT-compiled
    expect(result).not.toContain('import { html }');
    expect(result).not.toContain("from '@pithyjs/core'");
    // Factory should still exist
    expect(result).toContain('function __f_');
  });

  it('strips html specifier but keeps other specifiers from same import', () => {
    const code = `
      import { html, signal } from '@pithyjs/core';
      const x = html\`<div>hello</div>\`;
    `;
    const result = transformAot(code);

    // html should be removed, signal should remain
    expect(result).not.toMatch(/\bhtml\b.*from/);
    expect(result).toContain('signal');
    expect(result).toContain('@pithyjs/core');
  });

  it('keeps html import when ${expr} forces JIT fallback', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const code = `
        import { html } from '@pithyjs/core';
        const name = "world";
        const x = html\`<div>\${name}</div>\`;
      `;
      const result = transformAot(code);

      // html import should remain — template fell back to JIT
      expect(result).toContain('html(');
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('keeps html import when codegen fails', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    __forceCodegenThrow = true;
    try {
      const code = `
        import { html } from '@pithyjs/core';
        const x = html\`<div>hello</div>\`;
      `;
      const result = transformAot(code);

      // html import should remain — codegen failed, fell back to runtime
      expect(result).toContain('html(');
    } finally {
      __forceCodegenThrow = false;
      warnSpy.mockRestore();
    }
  });

  it('keeps html import when AOT is disabled', () => {
    const code = `
      import { html } from '@pithyjs/core';
      const x = html\`<div>hello</div>\`;
    `;
    const result = transformNoAot(code);

    // Non-AOT: html import should remain
    expect(result).toContain('html(');
  });

  it('strips html import with multiple templates all AOT-compiled', () => {
    const code = `
      import { html } from '@pithyjs/core';
      const a = html\`<div>first</div>\`;
      const b = html\`<span>second</span>\`;
    `;
    const result = transformAot(code);

    // Both templates AOT-compiled — html import stripped
    expect(result).not.toContain('import { html }');
    expect(result).toContain('function __f_');
  });

  it('keeps html import when mix of AOT and JIT templates', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const code = `
        import { html } from '@pithyjs/core';
        const a = html\`<div>aot</div>\`;
        const name = "jit";
        const b = html\`<div>\${name}</div>\`;
      `;
      const result = transformAot(code);

      // One AOT, one JIT — html import must stay
      expect(result).toContain('html(');
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('strips html import when the call form is AOT-compiled too', () => {
    const code = `
      import { html } from '@pithyjs/core';
      const a = html\`<div>aot</div>\`;
      const b = html("<div>manual</div>", { name: "world" });
    `;
    const result = transformAot(code);

    expect(result).not.toContain("@pithyjs/core'");
    expect(result).not.toMatch(/\bhtml\(/);
  });

  it('keeps html import when a call form cannot be AOT-compiled', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const code = `
        import { html } from '@pithyjs/core';
        const a = html\`<div>aot</div>\`;
        const b = html(template, { name: "world" });
      `;
      const result = transformAot(code);

      expect(result).toMatch(/import \{ html \} from ['"]@pithyjs\/core['"]/);
      expect(result).toContain('html(template');
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('handles aliased html import from @pithyjs/core', () => {
    const code = `
      import { html as h } from '@pithyjs/core';
      const x = h\`<div>hello</div>\`;
    `;
    const result = transformAot(code);

    // Aliased html should be AOT-compiled and import stripped
    expect(result).toContain('function __f_');
    expect(result).not.toContain('import { html as h }');
  });

  it('compiles every local name html is imported under', () => {
    const code = `
      import { html as h } from '@pithyjs/core';
      import { html } from '@pithyjs/core';
      const x = h\`<div>alias</div>\`;
      const y = html("<p>call</p>", { __importedIdentifiers: new Set() });
    `;
    const result = transformAot(code);

    expect(result.match(/function __f_/g)).toHaveLength(2);
    expect(result).not.toMatch(/\bh`/);
    expect(result).not.toMatch(/import \{[^}]*\bhtml\b/);
  });

  it('does not transform aliased html from foreign packages', () => {
    const code = `
      import { html as litHtml } from 'lit';
      const x = litHtml\`<div>hello</div>\`;
    `;
    const result = transformAot(code);

    // Foreign html alias should NOT be AOT-transformed
    expect(result).not.toContain('function __f_');
    expect(result).toContain('lit');
  });

  it('does not strip html import from other packages', () => {
    const code = `
      import { html } from 'some-other-lib';
      import { signal } from '@pithyjs/core';
      const x = html\`<div>hello</div>\`;
    `;
    const result = transformAot(code);

    // html from 'some-other-lib' must NOT be stripped
    expect(result).toContain('some-other-lib');
  });
});

// ─── strictAot mode ──────────────────────────────────────────────────────────

describe('strictAot mode', () => {
  it('throws when strictAot and template contains ${expr}', () => {
    const code = `
      import { html } from '@pithyjs/core';
      const name = "world";
      const x = html\`<div>\${name}</div>\`;
    `;

    expect(() => transformAot(code, { strictAot: true })).toThrow(
      /jit-fallback/
    );
  });

  it('does not throw on normal {{ }} templates with strictAot', () => {
    const code = `
      import { html } from '@pithyjs/core';
      const x = html\`<div>{{ name }}</div>\`;
    `;

    expect(() => transformAot(code, { strictAot: true })).not.toThrow();
  });

  it('still warns (not throws) when strictAot is false', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const code = `
        import { html } from '@pithyjs/core';
        const name = "world";
        const x = html\`<div>\${name}</div>\`;
      `;

      expect(() => transformAot(code, { strictAot: false })).not.toThrow();
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('jit-fallback')
      );
    } finally {
      warnSpy.mockRestore();
    }
  });
});

describe('self-closing component tags', () => {
  /**
   * `parseTemplate` expands `<Foo />` to `<Foo /></Foo>` before handing the
   * template to parse5, because HTML has no self-closing form for an unknown
   * element and parse5 otherwise leaves the tag open and adopts every following
   * sibling as its child. This plugin re-implements that pipeline and did not
   * do the expansion, so an AOT build nested the rest of the template inside the
   * first component and lost it when the placeholder was swapped at bind time.
   * `apps/studio` built to a bare header.
   *
   * Asserted on the append form rather than on the tree: `parent.append(a,b)`
   * versus `a.append(b)` is the entire difference between the two behaviours,
   * and it is what the generated factory actually executes.
   */
  it('keeps siblings that follow a self-closing component as siblings', () => {
    const code = `
      import { html } from '@pithyjs/core';
      import Banner from './Banner';
      const x = html\`<div class="root"><Banner /><span class="after"></span></div>\`;
    `;

    const out = transformAot(code);

    // Babel decides the spacing, so match on structure rather than on an exact
    // string — an assertion that breaks when the printer changes its mind gets
    // deleted rather than fixed.
    const varFor = (tag: string): string | undefined =>
      out.match(
        new RegExp(
          `const\\s+(\\w+)\\s*=\\s*document\\.createElement\\('${tag}'\\)`
        )
      )?.[1];

    const root = varFor('div');
    const banner = varFor('Banner');
    const after = varFor('span');

    expect(root, 'root div not emitted').toBeTruthy();
    expect(banner, 'component placeholder not emitted').toBeTruthy();
    expect(after, 'sibling after the component not emitted').toBeTruthy();

    expect(out, 'the root must receive both children').toMatch(
      new RegExp(`${root}\\.append\\(${banner},\\s*${after}\\)`)
    );
    expect(
      out,
      'the sibling was adopted as the component\u2019s child'
    ).not.toMatch(new RegExp(`${banner}\\.append`));
  });
});

describe('component prop name casing', () => {
  /**
   * parse5 lowercases attribute names, so the original casing is recovered from
   * a map built by scanning the template. The AOT path used a local copy of
   * that scanner whose regex was anchored at `<`:
   *
   *   /<[^>]*?\s+([a-zA-Z][a-zA-Z0-9-]*)\s*=/g
   *
   * Each match consumed from the tag opener through the attribute, so the next
   * match needed another `<` — only the FIRST attribute of each tag was ever
   * mapped. A component's first prop kept its casing and every later one was
   * lowercased, which is why `ariaLabel` reached SegmentedControl as
   * `arialabel` and the built studio rendered a tab strip with no accessible
   * name. Two props are the minimum that can express it; one passes either way.
   */
  it('preserves camelCase on props after the first', () => {
    const code = `
      import { html } from '@pithyjs/core';
      import Widget from './Widget';
      const x = html\`<div><Widget items="rows" ariaLabel="label" onChange="cb" /></div>\`;
    `;

    const out = transformAot(code);

    expect(out).toContain("'ariaLabel'");
    expect(out).toContain("'onChange'");
    expect(out, 'a prop reached the component lowercased').not.toContain(
      "'arialabel'"
    );
    expect(out).not.toContain("'onchange'");
  });
});

describe('function bindings in a template expression (BUG-096)', () => {
  const contextOf = (out: string) => {
    const end = out.indexOf('__importedIdentifiers');
    return out.slice(out.lastIndexOf('{', end) + 1, end).replace(/\s+/g, '');
  };

  it.each([false, true])('hoists only the free names, aot: %s', aot => {
    const code = `
        const v = 1;
        const pick = (x: unknown) => x;
        const item = () => 1;
        const x = html\`<p
          [title]="(({ a }, [b], d = 1, ...r) => a + b + d + r.length)({ a: v }, [v])"
          [data-m]="({ m(value) { return value } }).m(v)"
          [data-f]="(function () { const y = 1; return y })()"
          @click="(item) => pick(item)">{{ item() }}</p>\`;
      `;
    expect(contextOf(transformAot(code, { aot }))).toBe('v,pick,item,');
  });
});

describe('html() call form', () => {
  it('compiles a string-literal template and passes the context through', () => {
    const code = `
      import { html } from '@pithyjs/core';
      const ctx = { name };
      export const a = html("<p>{{ name }}</p>", ctx);
    `;
    const result = transformAot(code);

    expect(result).toMatch(/export const a = __f_[0-9a-f]{8}\(ctx\);/);
    expect(result).toMatch(/e:\s*'name'/);
  });

  it('compiles an expression-free template literal', () => {
    const code = `
      import { html } from '@pithyjs/core';
      export const a = html(\`<p @click="go()">x</p>\`, { go });
    `;
    const result = transformAot(code);

    expect(result).toMatch(/__f_[0-9a-f]{8}\(\{\s*go\s*\}\)/);
    expect(result).toMatch(/t:\s*'event'/);
  });

  it('passes an empty context when the call has none, as the runtime does', () => {
    const code = `
      import { html } from '@pithyjs/core';
      const name = 'x';
      export const a = html("<p>{{ name }}</p>");
    `;
    const result = transformAot(code);

    expect(result).toMatch(/export const a = __f_[0-9a-f]{8}\(\{\}\);/);
  });

  const SET = `__importedIdentifiers: new Set(['TreeNode'])`;
  const recursive = (setup: string, context: string) => `
    import { html } from '@pithyjs/core';
    export default function TreeNode({ nodes }) {
      ${setup}
      return html(\`<div><TreeNode nodes="nodes"></TreeNode></div>\`, ${context});
    }
  `;

  it.each([
    ['an inline context', '', `{ nodes, TreeNode, ${SET} }`],
    [
      'a const-bound context',
      `const ctx = { nodes, TreeNode, ${SET} };`,
      'ctx',
    ],
    ['an inline context cast as const', '', `{ TreeNode, ${SET} } as const`],
    [
      'an inline context under satisfies',
      '',
      `{ TreeNode, ${SET} } satisfies Record<string, unknown>`,
    ],
    [
      'a const-bound context cast as const',
      `const ctx = { TreeNode, ${SET} } as const;`,
      'ctx',
    ],
    [
      'a lowercase key that shares the component name, listed first',
      '',
      `{ treeNode, TreeNode, ${SET} }`,
    ],
    [
      'a context that spreads before the set',
      '',
      `{ ...props, TreeNode, ${SET} }`,
    ],
  ])(
    'compiles a tag named in __importedIdentifiers of %s',
    (_label, setup, context) => {
      const result = transformAot(recursive(setup, context), {
        strictAot: true,
      });

      expect(result).toMatch(/t:\s*'comp'/);
      expect(result).toMatch(/tag:\s*'TreeNode'/);
      expect(result).not.toMatch(/import \{ html \}/);
    }
  );

  it.each([
    ['a context key alone', '', '{ nodes, TreeNode }'],
    ['a spread context', `const base = { TreeNode, ${SET} };`, '{ ...base }'],
    [
      'a context that spreads after the set',
      '',
      `{ TreeNode, ${SET}, ...props }`,
    ],
    ['a reassignable context', `let ctx = { TreeNode, ${SET} };`, 'ctx'],
    ['a computed context', 'const ctx = makeCtx(TreeNode);', 'ctx'],
    [
      'a set that is not a literal',
      '',
      '{ TreeNode, __importedIdentifiers: names }',
    ],
    [
      'a destructured sibling',
      `const { rest } = { rest: {}, TreeNode, ${SET} };`,
      'rest',
    ],
  ])(
    'does not compile a component tag it cannot resolve through %s',
    (_label, setup, context) => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const code = recursive(setup, context);
        const result = transformAot(code);

        expect(result).not.toContain('__f_');
        expect(result).toMatch(/import \{ html \} from ['"]@pithyjs\/core['"]/);
        expect(warnSpy).toHaveBeenCalledTimes(1);
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining('[pithy:aot:jit-fallback]')
        );
        expect(() => transformAot(code, { strictAot: true })).toThrow(
          /jit-fallback/
        );
      } finally {
        warnSpy.mockRestore();
      }
    }
  );

  it('does not treat an import as a component unless the context names it', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const code = `
        import { html } from '@pithyjs/core';
        import { Card } from './card';
        export const a = html("<Card></Card>", { Card });
      `;

      expect(transformAot(code)).not.toContain('__f_');
      expect(warnSpy).toHaveBeenCalledTimes(1);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it.each([
    ['a call result', 'makeCtx()'],
    ['a parameter', 'ctx'],
    ['an imported value', 'styles'],
    ['a const string', 'css'],
    ['null', 'null'],
    ['a string literal', '"p{}"'],
  ])(
    'leaves a call whose second argument is %s for the runtime',
    (_label, second) => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const code = `
          import { html } from '@pithyjs/core';
          import styles from './x.css?inline';
          const css = '.a{}';
          export const a = ctx => html("<p>x</p>", ${second});
        `;
        const result = transformAot(code);

        expect(result).not.toContain('__f_');
        expect(warnSpy).toHaveBeenCalledTimes(1);
        expect(() => transformAot(code, { strictAot: true })).toThrow(
          /jit-fallback/
        );
      } finally {
        warnSpy.mockRestore();
      }
    }
  );

  it('compiles through an object literal with a spread when no tag needs it', () => {
    const code = `
      import { html } from '@pithyjs/core';
      export const a = html("<p>{{ name }}</p>", { ...base });
    `;
    const result = transformAot(code, { strictAot: true });

    expect(result).toMatch(/__f_[0-9a-f]{8}\(\{\s*\.\.\.base\s*\}\)/);
  });

  it.each([["''"], ["'   '"], ['``']])(
    'compiles an empty template %s to an empty factory',
    template => {
      const code = `
        import { html } from '@pithyjs/core';
        export const a = html(${template}, {});
      `;
      const result = transformAot(code, { strictAot: true });

      expect(result).toMatch(/export const a = __f_[0-9a-f]{8}\(\{\}\);/);
      expect(result).not.toMatch(/import \{ html \}/);
    }
  );

  it('takes the last __importedIdentifiers when the key is repeated', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const code = `
        import { html } from '@pithyjs/core';
        export const a = html("<Alpha></Alpha>", {
          __importedIdentifiers: new Set(['Alpha']),
          __importedIdentifiers: new Set(['Beta']),
        });
      `;

      expect(transformAot(code)).not.toContain('__f_');
      expect(warnSpy).toHaveBeenCalledTimes(1);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it.each(['undefined', 'void 0', 'null', "''"])(
    'treats a css argument of %s as absent',
    css => {
      const code = `
        import { html } from '@pithyjs/core';
        export const a = html("<p>x</p>", {}, ${css});
      `;
      const result = transformAot(code, { strictAot: true });

      expect(result).toMatch(/__f_[0-9a-f]{8}\(\{\}\)/);
    }
  );

  it('follows an aliased import', () => {
    const code = `
      import { html as h } from '@pithyjs/core';
      export const a = h("<p>x</p>", {});
    `;
    const result = transformAot(code);

    expect(result).toMatch(/export const a = __f_[0-9a-f]{8}\(\{\}\);/);
  });

  it('leaves a local function named html alone', () => {
    const code = `
      import { html } from '@pithyjs/core';
      export function render(html) {
        return html("<p>x</p>", {});
      }
    `;
    const result = transformAot(code);

    expect(result).toContain('html("<p>x</p>", {})');
    expect(result).not.toContain('__f_');
  });

  it('leaves html from another package alone', () => {
    const code = `
      import { html } from 'lit';
      export const a = html("<p>x</p>", {});
    `;
    const result = transformAot(code);

    expect(result).not.toContain('__f_');
  });

  it('is untouched when aot is disabled', () => {
    const code = `
      import { html } from '@pithyjs/core';
      export const a = html("<p>x</p>", {});
    `;
    const result = transformAot(code, { aot: false });

    expect(result).toContain('html("<p>x</p>", {})');
  });

  it.each([
    ['a dynamic template', 'html(template, {})'],
    ['a template literal with expressions', 'html(`<p>${x}</p>`, {})'],
    ['a css argument', 'html("<p>x</p>", {}, css)'],
    ['a css string in context position', 'html("<p>x</p>", "p{}")'],
  ])('warns and leaves %s for the runtime', (_label, call) => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const code = `
        import { html } from '@pithyjs/core';
        export const a = ${call};
      `;
      const result = transformAot(code);

      expect(result).not.toContain('__f_');
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[pithy:aot:jit-fallback]')
      );
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('fails the build under strictAot when a call cannot be compiled', () => {
    const code = `
      import { html } from '@pithyjs/core';
      export const a = html(template, {});
    `;

    expect(() => transformAot(code, { strictAot: true })).toThrow(
      /jit-fallback/
    );
  });

  it.each([
    ['aot', true],
    ['non-aot', false],
  ])(
    'still transforms a template nested in a ${expr} of another (%s)',
    (_label, aot) => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const code = `
          import { html } from '@pithyjs/core';
          const n = 1;
          export const a = html\`<p>\${html\`<b>{{ n }}</b>\`.el}</p>\`;
        `;
        const result = transformAot(code, { aot });

        expect(result).not.toMatch(/html`<b>/);
        expect(result).toMatch(aot ? /__f_[0-9a-f]{8}\(\{\s*n,/ : /\{\s*n,/);
      } finally {
        warnSpy.mockRestore();
      }
    }
  );

  it('reports a ${expr} tagged template once', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const code = `
        import { html } from '@pithyjs/core';
        const name = "world";
        export const a = html\`<div>\${name}</div>\`;
      `;
      transformAot(code);

      expect(warnSpy).toHaveBeenCalledTimes(1);
    } finally {
      warnSpy.mockRestore();
    }
  });
});
