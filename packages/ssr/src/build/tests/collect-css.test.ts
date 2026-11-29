/**
 * Tests for CSS extraction from Vite-transformed JS modules.
 *
 * Covers the regex matching and unescape logic used by collectCss()
 * to extract CSS from Vite's JS-wrapped CSS output.
 */

import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, it, expect, vi } from 'vitest';
import {
  collectCss,
  extractCssFromJs,
  unescapeCssString,
  looksLikeJs,
  entryToUrl,
  normalizeModuleUrl,
  moduleKeyFromUrl,
  isDesignSystemVirtualModule,
  DS_VIRTUAL_ID,
} from '../collect-css.js';
import { themeToCss, DEFAULT_THEME } from '@pithyjs/design-system';

// ---------------------------------------------------------------------------
// extractCssFromJs
// ---------------------------------------------------------------------------

describe('extractCssFromJs', () => {
  it('extracts from const __vite__css = "..."', () => {
    const code = 'const __vite__css = "body { color: red; }"';
    expect(extractCssFromJs(code)).toBe('body { color: red; }');
  });

  it('extracts from export default "..."', () => {
    const code = 'export default "h1 { font-size: 2rem; }"';
    expect(extractCssFromJs(code)).toBe('h1 { font-size: 2rem; }');
  });

  it('extracts from __vite_ssr_export_default__("...")', () => {
    const code =
      '__vite_ssr_export_default__(".container { max-width: 80rem; }")';
    expect(extractCssFromJs(code)).toBe('.container { max-width: 80rem; }');
  });

  it('handles escaped newlines and tabs', () => {
    const code =
      'const __vite__css = "body {\\n  color: red;\\n\\tmargin: 0;\\n}"';
    const result = extractCssFromJs(code);
    expect(result).toContain('\n  color: red;');
    expect(result).toContain('\tmargin: 0;');
  });

  it('handles escaped quotes inside CSS', () => {
    const code = 'const __vite__css = "content: \\"hello\\""';
    expect(extractCssFromJs(code)).toBe('content: "hello"');
  });

  it('handles escaped backslashes', () => {
    const code =
      'const __vite__css = ".icon::before { content: \\"\\\\e001\\"; }"';
    expect(extractCssFromJs(code)).toBe('.icon::before { content: "\\e001"; }');
  });

  it('returns null for non-CSS JS code', () => {
    expect(extractCssFromJs('export const foo = 42;')).toBeNull();
    expect(extractCssFromJs('module.exports = {}')).toBeNull();
  });

  it('returns null for empty input', () => {
    expect(extractCssFromJs('')).toBeNull();
  });

  it('extracts multiline CSS content', () => {
    const code = `const __vite__css = ".a { color: red; }\\n.b { color: blue; }"`;
    const result = extractCssFromJs(code);
    expect(result).toContain('.a { color: red; }');
    expect(result).toContain('.b { color: blue; }');
  });
});

// ---------------------------------------------------------------------------
// looksLikeJs
// ---------------------------------------------------------------------------

describe('looksLikeJs', () => {
  it('detects Vite HMR wrapper code', () => {
    const viteWrapper = [
      'import { createHotContext as __vite__createHotContext } from "/@vite/client";',
      'import.meta.hot = __vite__createHotContext("/@id/test.css");',
      'const __vite__css = ".a { color: red; }";',
      'import { updateStyle } from "/@vite/client";',
      'export default __vite__css;',
    ].join('\n');
    expect(looksLikeJs(viteWrapper)).toBe(true);
  });

  it('detects code with const/let/var declarations', () => {
    expect(looksLikeJs('const x = 42;')).toBe(true);
    expect(looksLikeJs('let foo = "bar";')).toBe(true);
    expect(looksLikeJs('var name = "test";')).toBe(true);
  });

  it('detects import/export statements', () => {
    expect(looksLikeJs('import { foo } from "bar";')).toBe(true);
    expect(looksLikeJs('export default css;')).toBe(true);
  });

  it('detects import.meta usage', () => {
    expect(looksLikeJs('import.meta.hot.accept();')).toBe(true);
  });

  it('detects Vite wrapper identifiers without JS keywords', () => {
    expect(
      looksLikeJs('__vite_ssr_export_default__(".a { color: red }")')
    ).toBe(true);
    expect(looksLikeJs('__vite__css = ".a { color: red }"')).toBe(true);
    expect(looksLikeJs('updateStyle(__vite__id, __vite__css)')).toBe(true);
  });

  it('returns false for plain CSS', () => {
    expect(looksLikeJs('body { color: red; }')).toBe(false);
    expect(looksLikeJs('.container { max-width: 80rem; }')).toBe(false);
    expect(
      looksLikeJs('@media (min-width: 768px) { .col { width: 50%; } }')
    ).toBe(false);
  });

  it('returns false for CSS with pseudo-selectors and functions', () => {
    expect(looksLikeJs(':root { --color: red; }')).toBe(false);
    expect(looksLikeJs('.btn:hover { opacity: 0.8; }')).toBe(false);
    expect(looksLikeJs('width: calc(100% - 2rem);')).toBe(false);
  });

  it('returns false for CSS @import and var() constructs', () => {
    expect(looksLikeJs('@import url("theme.css");')).toBe(false);
    expect(looksLikeJs('color: var(--primary-color);')).toBe(false);
    expect(looksLikeJs('@import "reset.css";')).toBe(false);
    expect(looksLikeJs(':root { --bg: var(--surface); }')).toBe(false);
  });

  it('returns false for empty string', () => {
    expect(looksLikeJs('')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// unescapeCssString
// ---------------------------------------------------------------------------

describe('unescapeCssString', () => {
  it('unescapes \\n to newline', () => {
    expect(unescapeCssString('a\\nb')).toBe('a\nb');
  });

  it('unescapes \\t to tab', () => {
    expect(unescapeCssString('a\\tb')).toBe('a\tb');
  });

  it('unescapes \\" to quote', () => {
    expect(unescapeCssString('a\\"b')).toBe('a"b');
  });

  it('unescapes \\\\ to backslash', () => {
    expect(unescapeCssString('a\\\\b')).toBe('a\\b');
  });

  it('handles multiple escapes in one string', () => {
    expect(unescapeCssString('.a {\\n\\tcontent: \\"x\\";\\n}')).toBe(
      '.a {\n\tcontent: "x";\n}'
    );
  });

  it('returns plain strings unchanged', () => {
    expect(unescapeCssString('body { margin: 0; }')).toBe(
      'body { margin: 0; }'
    );
  });
});

// ---------------------------------------------------------------------------
// SSG delivery gate: the design-system static palette must survive collectCss()
// ---------------------------------------------------------------------------

describe('collectCss — design system static palette (SSG delivery)', () => {
  /** Wrap CSS the way Vite wraps a CSS module it has transformed to JS. */
  function viteWrap(css: string): string {
    return `const __vite__css = ${JSON.stringify(css)}\nexport default __vite__css`;
  }

  function createFakeVite(virtualModuleCss: string) {
    const requested: string[] = [];
    return {
      requested,
      vite: {
        transformRequest: async (url: string) => {
          requested.push(url);
          if (url === 'virtual:pithy-design-system') {
            return { code: viteWrap(virtualModuleCss) };
          }
          return null;
        },
        moduleGraph: { idToModuleMap: new Map() },
      } as unknown as Parameters<typeof collectCss>[0],
    };
  }

  // @codex:example pithy.ssr
  it('inlines the palette emitted by themeToCss into static-only SSG CSS', async () => {
    const palette = themeToCss(DEFAULT_THEME, { defaultMode: 'light' });
    const { vite, requested } = createFakeVite(palette);

    const collected = await collectCss(vite);

    expect(requested).toContain('virtual:pithy-design-system');

    // Base token, state variant and rgb fallback all survive.
    expect(collected).toMatch(/--color-primary:\s*oklch\(/);
    expect(collected).toMatch(/--color-primary-hover:\s*oklch\(/);
    expect(collected).toMatch(/--color-primary-rgb:\s*\d+, \d+, \d+/);

    // The bare :root block is what paints SSG HTML that has no data-theme attr.
    // SSG HTML has no data-theme attribute, so the no-attribute selector is
    // what paints it. Matched loosely because themeToCss groups that selector
    // with its default mode's — `:root:not([data-theme]), :root[data-theme=…]`
    // — rather than emitting the same declarations twice.
    expect(collected).toMatch(/:root:not\(\[data-theme\]\)[^{]*\{/);
    expect(collected).toContain(":root[data-theme='dark']");
  });

  it('does not mistake the palette for JS wrapper code', async () => {
    const palette = themeToCss(DEFAULT_THEME, { defaultMode: 'light' });
    expect(looksLikeJs(palette)).toBe(false);
  });

  it('collects the palette even when the module graph has no stylesheets', async () => {
    const palette = themeToCss(DEFAULT_THEME, { defaultMode: 'dark' });
    const { vite } = createFakeVite(palette);

    const collected = await collectCss(vite);
    expect(collected).toContain('/* design-system utilities */');
    expect(collected).toContain('--color-bg:');
  });
});

// ---------------------------------------------------------------------------
// Client-entry warming (Bug 1: SSR never executes the client entry)
// ---------------------------------------------------------------------------

describe('entryToUrl', () => {
  it('makes a root-relative entry into a root-absolute request URL', () => {
    expect(entryToUrl('src/main.ts')).toBe('/src/main.ts');
    expect(entryToUrl('./src/main.ts')).toBe('/src/main.ts');
    expect(entryToUrl('/src/main.ts')).toBe('/src/main.ts');
  });

  it('normalizes Windows separators', () => {
    expect(entryToUrl('src\\main.ts')).toBe('/src/main.ts');
  });
});

describe('normalizeModuleUrl', () => {
  it('collapses the two /@fs spellings Vite uses for the same file', () => {
    expect(normalizeModuleUrl('/@fs//Users/x/a.scss')).toBe(
      normalizeModuleUrl('/@fs/Users/x/a.scss')
    );
  });

  it('leaves an ordinary url untouched', () => {
    expect(normalizeModuleUrl('/src/styles.css')).toBe('/src/styles.css');
  });
});

describe('moduleKeyFromUrl', () => {
  // The two are NOT interchangeable, and `visited` / the import-enqueue guard
  // must derive keys the same way: a key stored stripped can never match a
  // lookup that kept the prefix.
  it('strips the /@fs prefix that normalizeModuleUrl keeps', () => {
    const url = '/@fs/Users/x/a.scss';

    expect(normalizeModuleUrl(url)).toBe('/@fs/Users/x/a.scss');
    expect(moduleKeyFromUrl(url)).toBe('/Users/x/a.scss');
  });

  it('leaves a root-relative url alone', () => {
    expect(moduleKeyFromUrl('/src/styles.css')).toBe('/src/styles.css');
  });

  it('keys both /@fs spellings of one module alike', () => {
    expect(moduleKeyFromUrl('/@fs//Users/x/a.scss')).toBe(
      moduleKeyFromUrl('/@fs/Users/x/a.scss')
    );
  });
});

describe('isDesignSystemVirtualModule', () => {
  it.each([
    ['a prefixed sibling id', 'virtual:pithy-design-system-print.css'],
    ['a suffixed sibling id', '\0virtual:pithy-design-system-dark.css'],
    ['the id embedded in a path', '/src/virtual:pithy-design-system/x.css'],
  ])('does not match %s', (_label, url) => {
    // This predicate gates the whole design-system verdict, so a false positive
    // marks a token-less export as fine and exits 0. A substring test passed
    // all three of these; no such module exists today, which is exactly why it
    // would go wrong silently the day one does.
    expect(isDesignSystemVirtualModule(url)).toBe(false);
  });

  it('matches the bare url spelling, which the real graph uses', () => {
    // `mod.url` carries no `.css` — the spelling that made the recovery walk
    // unreachable when the filter was keyed on it.
    expect(isDesignSystemVirtualModule('virtual:pithy-design-system')).toBe(
      true
    );
  });

  it('ignores a query suffix', () => {
    expect(
      isDesignSystemVirtualModule('virtual:pithy-design-system.css?direct')
    ).toBe(true);
  });

  // Regression: once the entry is warmed this module is in the graph as
  // `\0virtual:pithy-design-system.css` — null-prefixed AND .css-suffixed, so
  // it passes the stylesheet filter and the whole design system (palette
  // included) gets emitted a second time.
  it('recognizes the null-byte-prefixed .css form Vite puts in the graph', () => {
    expect(
      isDesignSystemVirtualModule('\0virtual:pithy-design-system.css')
    ).toBe(true);
    expect(isDesignSystemVirtualModule('virtual:pithy-design-system')).toBe(
      true
    );
  });

  it('does not match ordinary stylesheets', () => {
    expect(isDesignSystemVirtualModule('/src/styles.css')).toBe(false);
  });
});

describe('collectCss — client entry warming', () => {
  function viteWrap(css: string): string {
    return `const __vite__css = ${JSON.stringify(css)}\nexport default __vite__css`;
  }

  /**
   * Fake dev server modelling the real shape of the bug: the entry imports a
   * stylesheet aggregate, the aggregate `@use`s a partial (already inlined by
   * Sass), and the design-system virtual module is present in the graph under
   * its null-prefixed .css alias.
   */
  function createFakeVite() {
    const requested: string[] = [];
    const css: Record<string, string> = {
      '/src/ui-kit.scss': '.ui-button{color:red}',
      '/src/ui-kit-partial.scss': '.ui-button{color:red}', // inlined in aggregate
      '/src/styles.css': 'body{margin:0}',
      '\0virtual:pithy-design-system.css': ':root{--color-bg:white}',
    };
    const imports: Record<string, string[]> = {
      '/src/main.ts': [
        '/src/ui-kit.scss',
        '/src/styles.css',
        '\0virtual:pithy-design-system.css',
      ],
      '/src/ui-kit.scss': ['/src/ui-kit-partial.scss'],
    };
    // Vite registers a module in the graph when it is transformed — a module
    // nothing ever requests is simply absent. Modelling that is the whole
    // point: the partial must stay out of the graph.
    const idToModuleMap = new Map<string, { url: string }>();
    return {
      requested,
      vite: {
        transformRequest: async (url: string) => {
          requested.push(url);
          if (url === 'virtual:pithy-design-system') {
            return { code: viteWrap(':root{--color-bg:white}') };
          }
          if (css[url]) {
            idToModuleMap.set(url, { url });
            return { code: viteWrap(css[url]) };
          }
          return null;
        },
        moduleGraph: {
          idToModuleMap,
          getModuleByUrl: async (url: string) => ({
            url,
            importedModules: new Set(
              (imports[url] ?? []).map(u => ({ url: u }))
            ),
          }),
        },
      } as unknown as Parameters<typeof collectCss>[0],
    };
  }

  it('pulls in stylesheets the client entry imports', async () => {
    const { vite, requested } = createFakeVite();
    const collected = await collectCss(vite, 'src/main.ts');

    // Without warming, SSR never loads main.ts and none of this is reachable.
    expect(requested).toContain('/src/main.ts');
    expect(collected).toContain('.ui-button');
    expect(collected).toContain('body{margin:0}');
  });

  it('does not descend into a stylesheet’s own imports', async () => {
    // Sass inlines `@use`d partials into the aggregate. Registering them too
    // would emit the same rules twice.
    const { vite } = createFakeVite();
    const collected = await collectCss(vite, 'src/main.ts');

    expect(collected.match(/\.ui-button/g)).toHaveLength(1);
  });

  it('emits the design-system module once, not twice', async () => {
    const { vite } = createFakeVite();
    const collected = await collectCss(vite, 'src/main.ts');

    expect(collected.match(/--color-bg:/g)).toHaveLength(1);
  });

  it('recovers the design system from the graph when the explicit collection fails', async () => {
    // The explicit `transformRequest('virtual:pithy-design-system')` can fail —
    // a changed Vite wrapper format, a transient transform error. Skipping the
    // module in the graph walk is only safe when that collection succeeded;
    // otherwise the design system would be dropped from the output entirely.
    const { vite } = createFakeVite();
    const original = vite.transformRequest.bind(vite);
    vite.transformRequest = (async (url: string) => {
      if (url === 'virtual:pithy-design-system') {
        throw new Error('simulated transform failure');
      }
      return original(url);
    }) as typeof vite.transformRequest;

    const collected = await collectCss(vite, 'src/main.ts');

    // Recovered from the graph copy, and still exactly once.
    expect(collected.match(/--color-bg:/g)).toHaveLength(1);
  });

  it('is a no-op when no entry is given', async () => {
    const { vite, requested } = createFakeVite();
    await collectCss(vite);

    expect(requested).not.toContain('/src/main.ts');
  });

  it('survives an entry that does not exist', async () => {
    const { vite } = createFakeVite();
    await expect(collectCss(vite, 'src/does-not-exist.ts')).resolves.toBeTypeOf(
      'string'
    );
  });
});

// ---------------------------------------------------------------------------
// Review follow-ups (PR #190) — each test pins one reported defect
// ---------------------------------------------------------------------------

describe('collectCss — review follow-ups', () => {
  function viteWrap(css: string): string {
    return `const __vite__css = ${JSON.stringify(css)}\nexport default __vite__css`;
  }

  it('warns when the client entry itself cannot be transformed', async () => {
    // The queue is seeded with exactly one item. If the entry throws, nothing
    // downstream is registered, the graph walk finds no app stylesheets, and
    // the build would otherwise exit 0 shipping styleless HTML — the very bug
    // this warming exists to prevent.
    const logs: string[] = [];
    const spy = vi.spyOn(console, 'log').mockImplementation(m => {
      logs.push(String(m));
    });

    const vite = {
      transformRequest: async (url: string) => {
        if (url === '/src/main.ts') throw new Error('boom');
        return null;
      },
      moduleGraph: {
        idToModuleMap: new Map(),
        getModuleByUrl: async () => null,
      },
    } as unknown as Parameters<typeof collectCss>[0];

    await collectCss(vite, 'src/main.ts');
    spy.mockRestore();

    expect(logs.join('\n')).toMatch(/client entry/i);
    expect(logs.join('\n')).toContain('entryClient');
  });

  it('warns when the entry resolves but cannot be looked up in the graph', async () => {
    // A rejection here is as costly as a failed transform: `mod` ends up
    // undefined, the walk stops before enqueueing a single import, and the
    // build emits styleless HTML and exits 0. Not warning would restore the
    // silent-success failure mode this warming exists to remove.
    const logs: string[] = [];
    const spy = vi.spyOn(console, 'log').mockImplementation(m => {
      logs.push(String(m));
    });

    const vite = {
      transformRequest: async () => ({ code: '' }),
      moduleGraph: {
        idToModuleMap: new Map(),
        getModuleByUrl: async () => {
          throw new Error('plugin resolveId exploded');
        },
      },
    } as unknown as Parameters<typeof collectCss>[0];

    await collectCss(vite, 'src/main.ts');
    spy.mockRestore();

    expect(logs.join('\n')).toMatch(/client entry/i);
    expect(logs.join('\n')).toContain('entryClient');
  });

  it('does not fail the build when getModuleByUrl rejects', async () => {
    // Collection runs after every route has rendered, so an escaping rejection
    // means the build dies having written nothing. Missing CSS is acceptable
    // here; a failed build is not.
    const vite = {
      transformRequest: async () => ({ code: viteWrap('body{margin:0}') }),
      moduleGraph: {
        idToModuleMap: new Map(),
        getModuleByUrl: async () => {
          throw new Error('plugin resolveId exploded');
        },
      },
    } as unknown as Parameters<typeof collectCss>[0];

    await expect(collectCss(vite, 'src/main.ts')).resolves.toBeTypeOf('string');
  });

  it('keeps a stylesheet that transforms to plain CSS instead of dropping it', async () => {
    // A plugin returning CSS directly, or a `?inline`/`?raw` variant, produces
    // no recognizable Vite wrapper. Previously that took the silent-drop path:
    // no chunk pushed AND no diagnostic logged.
    const url = '/src/plain.css';
    const vite = {
      transformRequest: async (u: string) =>
        u === url ? { code: '.plain{color:red}' } : null,
      moduleGraph: {
        idToModuleMap: new Map([[url, { url, id: url, file: url }]]),
        getModuleByUrl: async () => null,
      },
    } as unknown as Parameters<typeof collectCss>[0];

    const collected = await collectCss(vite);

    expect(collected).toContain('.plain{color:red}');
  });

  it('does not merge distinct modules whose query values contain a URL', async () => {
    // The old regex collapsed every repeated slash anywhere in the string, so
    // `?url=//cdn/x` and `?url=/cdn/x` keyed the same and one was dropped.
    const a = '/src/a.css?url=//cdn/x';
    const b = '/src/a.css?url=/cdn/x';
    const css: Record<string, string> = {
      [a]: '.from-a{color:red}',
      [b]: '.from-b{color:blue}',
    };
    const vite = {
      transformRequest: async (u: string) =>
        css[u] ? { code: viteWrap(css[u]) } : null,
      moduleGraph: {
        idToModuleMap: new Map([
          // `file` is the query-stripped path, so a real `.css` module shares it
          // across query variants. Mocking it as null would let `moduleKey` fall
          // through to `id` and pass without exercising the real path.
          [a, { url: a, id: a, file: '/src/a.css' }],
          [b, { url: b, id: b, file: '/src/a.css' }],
        ]),
        getModuleByUrl: async () => null,
      },
    } as unknown as Parameters<typeof collectCss>[0];

    const collected = await collectCss(vite);

    expect(collected).toContain('.from-a');
    expect(collected).toContain('.from-b');
  });

  it('stays silent when the app simply has no client entry', async () => {
    // `entryClient` defaults to "src/main.ts" whether or not the app has one, so
    // a config-only app would otherwise be warned on every build with no way to
    // silence it.
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const vite = {
      config: { root: mkdtempSync(join(tmpdir(), 'pithy-noentry-')) },
      transformRequest: async () => {
        throw new Error('ENOENT: no such file');
      },
      moduleGraph: {
        idToModuleMap: new Map(),
        getModuleByUrl: async () => undefined,
      },
    } as unknown as Parameters<typeof collectCss>[0];

    await collectCss(vite, 'src/main.ts');

    expect(
      log.mock.calls.filter(c => String(c[0]).includes('client entry'))
    ).toHaveLength(0);
    log.mockRestore();
  });

  it('still warns when an entry that does exist fails to transform', async () => {
    const root = mkdtempSync(join(tmpdir(), 'pithy-entry-'));
    mkdirSync(join(root, 'src'));
    writeFileSync(join(root, 'src', 'main.ts'), 'export {}');
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const vite = {
      config: { root },
      transformRequest: async () => {
        throw new Error('boom');
      },
      moduleGraph: {
        idToModuleMap: new Map(),
        getModuleByUrl: async () => undefined,
      },
    } as unknown as Parameters<typeof collectCss>[0];

    await collectCss(vite, 'src/main.ts');

    expect(
      log.mock.calls.filter(c => String(c[0]).includes('client entry'))
    ).toHaveLength(1);
    log.mockRestore();
  });

  it('keeps query variants of one file distinct', async () => {
    // `moduleKey` keys on `id`, not `file`: Vite strips the query from `file`,
    // so `?theme=dark` and `?theme=light` share one and keying on it drops a
    // sheet whose rules then never reach the output.
    const a = '/src/a.css?theme=dark';
    const b = '/src/a.css?theme=light';
    const css: Record<string, string> = {
      [a]: '.from-dark{color:black}',
      [b]: '.from-light{color:white}',
    };
    const vite = {
      transformRequest: async (u: string) =>
        css[u] ? { code: viteWrap(css[u]) } : null,
      moduleGraph: {
        idToModuleMap: new Map([
          [a, { url: a, id: a, file: '/src/a.css' }],
          [b, { url: b, id: b, file: '/src/a.css' }],
        ]),
        getModuleByUrl: async () => null,
      },
    } as unknown as Parameters<typeof collectCss>[0];

    const collected = await collectCss(vite);

    expect(collected).toContain('.from-dark');
    expect(collected).toContain('.from-light');
  });

  it('does not emit an entry sheet twice when the graph cannot resolve it', async () => {
    // The entry walk records the sheet from its `/@fs/` URL; the graph walk
    // later finds the same module under its bare path. Both must key alike.
    const entry = '/src/main.ts';
    const fsUrl = '/@fs/Users/x/a.css';
    const filePath = '/Users/x/a.css';
    const sheet = { url: fsUrl, id: filePath, file: filePath };
    const entryMod = {
      url: entry,
      id: entry,
      file: entry,
      importedModules: new Set([sheet]),
    };
    const vite = {
      transformRequest: async (u: string) =>
        u === fsUrl
          ? { code: viteWrap('.dup{color:red}') }
          : { code: 'export {}' },
      moduleGraph: {
        idToModuleMap: new Map([[filePath, sheet]]),
        getModuleByUrl: async (u: string) =>
          u === entry ? entryMod : undefined,
      },
    } as unknown as Parameters<typeof collectCss>[0];

    const collected = await collectCss(vite, 'src/main.ts');

    expect((collected.match(/\.dup\{/g) ?? []).length).toBe(1);
  });

  it('emits entry stylesheets before ones only the render reached', async () => {
    // Cascade order: in the client bundle the entry's imports evaluate before
    // any component's, so an equal-specificity app override wins. The module
    // graph is insertion-ordered and SSR rendering inserts component sheets
    // first, so iterating it alone would invert that.
    const uiKit = '/ui-kit/styles.scss';
    const component = '/src/components/header.scss';
    const css: Record<string, string> = {
      [uiKit]: '.ui-navbar{padding:0}',
      [component]: '.ui-navbar{padding:2rem}',
    };
    // Component sheet is already in the graph, as it would be after rendering.
    const idToModuleMap = new Map<
      string,
      { url: string; id: string; file: null }
    >([[component, { url: component, id: component, file: null }]]);
    const imports: Record<string, string[]> = { '/src/main.ts': [uiKit] };

    const vite = {
      transformRequest: async (u: string) => {
        if (css[u]) {
          idToModuleMap.set(u, { url: u, id: u, file: null });
          return { code: viteWrap(css[u]) };
        }
        return u === '/src/main.ts' ? { code: '' } : null;
      },
      moduleGraph: {
        idToModuleMap,
        getModuleByUrl: async (u: string) => ({
          url: u,
          id: u,
          file: null,
          importedModules: new Set((imports[u] ?? []).map(x => ({ url: x }))),
        }),
      },
    } as unknown as Parameters<typeof collectCss>[0];

    const collected = await collectCss(vite, 'src/main.ts');

    // Assert presence first: `indexOf` returns -1 for a missing snippet, and
    // -1 is less than any real index, so the ordering check alone would pass
    // for output that dropped the entry's stylesheet entirely.
    expect(collected).toContain('padding:0');
    expect(collected).toContain('padding:2rem');

    expect(collected.indexOf('padding:0')).toBeLessThan(
      collected.indexOf('padding:2rem')
    );
  });

  it('emits each stylesheet once even when both passes see it', async () => {
    const uiKit = '/ui-kit/styles.scss';
    const idToModuleMap = new Map<
      string,
      { url: string; id: string; file: null }
    >();
    const vite = {
      transformRequest: async (u: string) => {
        if (u === uiKit) {
          idToModuleMap.set(u, { url: u, id: u, file: null });
          return { code: viteWrap('.once{color:red}') };
        }
        return u === '/src/main.ts' ? { code: '' } : null;
      },
      moduleGraph: {
        idToModuleMap,
        getModuleByUrl: async (u: string) => ({
          url: u,
          id: u,
          file: null,
          importedModules: new Set(
            u === '/src/main.ts' ? [{ url: uiKit }] : []
          ),
        }),
      },
    } as unknown as Parameters<typeof collectCss>[0];

    const collected = await collectCss(vite, 'src/main.ts');

    expect(collected.match(/\.once/g)).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Design-system failure policy (BUG-028)
//
// A missing design system is the single failure that unstyles EVERY page, and
// for a static export "unstyled" is the finished artifact — there is no JS to
// come along later and fix it. It used to be one `console.log` line reading
// `Warning: could not collect design system CSS`, buried under a route failure
// in the same output, and the build still reported success.
//
// The promotion to a build failure is gated on whether the app DECLARED a
// design system — `config.designSystem` — not on whether a plugin happens to be
// registered. That distinction is the whole point: BUG-028's actual state was
// declared-in-`pithy.config.ts`, unserved-by-`vite.config.ts`, which a
// registration probe scored as "absent" and waved through at exit 0.
//
// It stays gated rather than unconditional so an app with no design system at
// all — a third-party consumer of `pithy-ssg`, which has no obligation to use
// ours — is not failed for a choice it is entitled to make. It is warned about
// loudly instead. (An earlier version of this comment cited
// `apps/e2e-test-app`; that app has no `ssg` script and never runs
// `pithy-ssg`, so it was never the case being protected.)
// ---------------------------------------------------------------------------

describe('collectCss — design-system failure policy', () => {
  function viteWrapCss(css: string): string {
    return `const __vite__css = ${JSON.stringify(css)}\nexport default __vite__css`;
  }

  /**
   * A fake Vite whose plugin container models a design-system plugin being
   * registered or not — the distinction the whole policy turns on.
   */
  function createGatedVite(opts: {
    /** What `transformRequest` does for the virtual module. */
    behaviour: 'ok' | 'throw' | 'empty';
  }): Parameters<typeof collectCss>[0] {
    return {
      transformRequest: async (url: string) => {
        if (url === 'virtual:pithy-design-system') {
          if (opts.behaviour === 'throw') {
            throw new Error(
              'Failed to load url virtual:pithy-design-system ' +
                '(resolved id: virtual:pithy-design-system). Does the file exist?'
            );
          }
          if (opts.behaviour === 'empty') return null;
          return { code: viteWrapCss(':root{--color-primary:oklch(50% 0 0)}') };
        }
        return null;
      },
      moduleGraph: { idToModuleMap: new Map() },
    } as unknown as Parameters<typeof collectCss>[0];
  }

  // @codex:example pithy.ssr.build.collect-css
  it('collects the CSS and reports nothing when the design system loads', async () => {
    const failures: Error[] = [];
    const collected = await collectCss(
      createGatedVite({ behaviour: 'ok' }),
      undefined,
      { onDesignSystemFailure: err => failures.push(err) }
    );

    expect(collected).toContain('--color-primary');
    expect(failures).toEqual([]);
  });

  it('reports a build failure when the app DECLARED a design system but the module throws', async () => {
    const failures: Error[] = [];
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    let collected: string;
    try {
      collected = await collectCss(
        createGatedVite({ behaviour: 'throw' }),
        undefined,
        {
          designSystemDeclared: true,
          onDesignSystemFailure: err => failures.push(err),
        }
      );

      // The message a reader actually sees has to name the module and say the
      // build failed — asserted, not merely allowed to leak to stderr.
      const said = error.mock.calls.map(call => String(call[0])).join('\n');
      expect(said).toContain('virtual:pithy-design-system');
      expect(said).toContain('build failure');
    } finally {
      error.mockRestore();
    }

    expect(failures).toHaveLength(1);
    expect(failures[0]).toBeInstanceOf(Error);
    expect(failures[0]?.message).toContain('virtual:pithy-design-system');
    // Still returns whatever it could gather: the failure is surfaced through
    // the diagnostic channel, never by throwing. `collectCss()` runs BEFORE any
    // page is written, so a throw here would turn a CSS problem into zero
    // output for the whole build — strictly worse than the bug being fixed.
    expect(typeof collected).toBe('string');
  });

  it('reports a build failure when a declared design system yields no CSS at all', async () => {
    // Not a throw — a wrapper-format change, or a transform that answers null.
    // The observable outcome is identical (no tokens in the artifact), so the
    // policy must be identical too.
    const failures: Error[] = [];
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await collectCss(createGatedVite({ behaviour: 'empty' }), undefined, {
        designSystemDeclared: true,
        onDesignSystemFailure: err => failures.push(err),
      });

      const said = error.mock.calls.map(call => String(call[0])).join('\n');
      expect(said).toContain('virtual:pithy-design-system');
    } finally {
      error.mockRestore();
    }

    expect(failures).toHaveLength(1);
  });

  // BUG-028's ACTUAL shape, and the case the first version of this gate could
  // not see: `pithy.config.ts` declares a design system, `vite.config.ts`
  // registers no plugin to serve it, so nothing resolves the id. A probe that
  // asked "is a plugin registered?" answered "no", took the lenient branch, and
  // shipped five unstyled pages at exit 0 — the bug, waved through by the gate
  // built to catch it. Declared-and-unserved is a build failure.
  it('fails when a DECLARED design system is served by nothing at all', async () => {
    const failures: Error[] = [];
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      await collectCss(createGatedVite({ behaviour: 'throw' }), undefined, {
        designSystemDeclared: true,
        onDesignSystemFailure: err => failures.push(err),
      });
    } finally {
      error.mockRestore();
    }

    expect(failures).toHaveLength(1);
  });

  it('warns but does not fail the build when the app declared no design system', async () => {
    const failures: Error[] = [];
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      await collectCss(createGatedVite({ behaviour: 'throw' }), undefined, {
        onDesignSystemFailure: err => failures.push(err),
      });

      expect(failures).toEqual([]);
      // Loud, but not fatal: an app may legitimately have no design system.
      const said = warn.mock.calls.map(call => String(call[0])).join('\n');
      expect(said).toContain('virtual:pithy-design-system');
    } finally {
      warn.mockRestore();
    }
  });

  it('stays silent when a registered module fails but the graph walk recovers it', async () => {
    // The explicit fetch is not the only route to this CSS — the graph walk
    // picks it up too. Reporting a failure the artifact does not actually have
    // would train everyone to ignore the message.
    // Keyed the way the REAL graph keys it, which is the whole point: `id` and
    // `file` carry `.css`, `url` does NOT. Modelling `url` as the `.css`
    // spelling made the fixture pass whether the walk keyed on `url` or on
    // `id`, so it could not tell the fix from the bug — reverting the fix left
    // all 68 tests green.
    const id = '\0virtual:pithy-design-system.css';
    const idToModuleMap = new Map([
      [id, { url: 'virtual:pithy-design-system', id, file: id }],
    ]);
    // The explicit fetch fails once and the walk's fetch succeeds — a TRANSIENT
    // failure, which is the only shape recovery can actually help with: both
    // fetches go through the same url, so a permanent failure fails both.
    let attempts = 0;
    const vite = {
      transformRequest: async (url: string) => {
        if (url === 'virtual:pithy-design-system') {
          attempts += 1;
          if (attempts === 1) throw new Error('boom');
          return { code: viteWrapCss(':root{--color-primary:oklch(50% 0 0)}') };
        }
        return null;
      },
      moduleGraph: { idToModuleMap },
    } as unknown as Parameters<typeof collectCss>[0];

    const failures: Error[] = [];
    const collected = await collectCss(vite, undefined, {
      onDesignSystemFailure: err => failures.push(err),
    });

    expect(collected).toContain('--color-primary');
    expect(failures).toEqual([]);
  });

  it('survives a Vite with no plugin container rather than crashing the build', async () => {
    // `pluginContainer` is deprecated in Vite 6 and absent from some
    // embeddings. Not being able to tell must degrade to the warn path, never
    // to a thrown TypeError inside the exporter.
    const vite = {
      transformRequest: async () => {
        throw new Error('nope');
      },
      moduleGraph: { idToModuleMap: new Map() },
    } as unknown as Parameters<typeof collectCss>[0];

    const failures: Error[] = [];
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await expect(
        collectCss(vite, undefined, {
          onDesignSystemFailure: err => failures.push(err),
        })
      ).resolves.toBeTypeOf('string');
      expect(failures).toEqual([]);
    } finally {
      warn.mockRestore();
    }
  });

  it('keeps working for callers that pass no diagnostic options', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await expect(
        collectCss(createGatedVite({ behaviour: 'throw' }))
      ).resolves.toBeTypeOf('string');
    } finally {
      error.mockRestore();
    }
  });

  it('stays silent when the graph walk recovers the module as UNWRAPPED css', async () => {
    // The sibling of the recovery case above, and the branch it was missing.
    // A plugin can answer with plain CSS rather than Vite's JS wrapper — a
    // `?inline`/`?raw` variant, or a plugin returning CSS directly — and the
    // collector takes it. Forgetting to record THAT recovery reported a build
    // failure, and exited 1, for an export whose artifact was completely fine.
    const id = '\0virtual:pithy-design-system.css';
    const idToModuleMap = new Map([
      [id, { url: 'virtual:pithy-design-system', id, file: id }],
    ]);
    let attempts = 0;
    const vite = {
      transformRequest: async (url: string) => {
        if (url === 'virtual:pithy-design-system') {
          attempts += 1;
          if (attempts === 1) throw new Error('boom');
          // Bare CSS: no `const __vite__css = "…"` wrapper to extract from.
          return { code: ':root{--color-primary:oklch(50% 0 0)}' };
        }
        return null;
      },
      moduleGraph: { idToModuleMap },
    } as unknown as Parameters<typeof collectCss>[0];

    const failures: Error[] = [];
    const collected = await collectCss(vite, undefined, {
      onDesignSystemFailure: err => failures.push(err),
    });

    expect(collected).toContain('--color-primary');
    expect(failures).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Drift guard: the collector's copy of the virtual module id
// ---------------------------------------------------------------------------

describe('DS_VIRTUAL_ID', () => {
  it('matches the id the design-system plugin actually registers', async () => {
    // Imported by relative path on purpose: `@pithyjs/vite-plugin` is a build
    // tool and deliberately NOT a dependency of `@pithyjs/ssr` — adding one so
    // production code could share a string constant would couple the runtime
    // package to the plugin package for nothing. A test can reach across the
    // workspace safely, and this is the assertion that stops the two spellings
    // from drifting apart.
    const { VIRTUAL_MODULE_ID } = await import(
      '../../../../vitePlugins/src/designSystemPlugin/types.js'
    );

    expect(DS_VIRTUAL_ID).toBe(VIRTUAL_MODULE_ID);
  });
});
