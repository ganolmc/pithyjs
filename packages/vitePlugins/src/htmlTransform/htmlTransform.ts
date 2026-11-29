/** @codex
{
  "id": "pithy.vite.html-transform-plugin",
  "title": "HTML Transform Vite Plugin",
  "category": "plugin",
  "description": "Babel-based Vite plugin that transforms html`…` tagged templates and literal html() calls in .ts and compiled .pithy modules, with optional AOT compilation to eliminate runtime HTML parsing.",
  "since": "0.0.1",
  "stability": "stable",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "htmlTransformAot.test.ts" },
    "integration": { "required": true, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import type { ESBuildOptions, PluginOption, ResolvedConfig } from 'vite';
import pithyBabelPlugin, {
  type PithyBabelPluginOptions,
} from '../babelPlugin/babelPlugin';
import type { ComponentScopesMap } from '../babelPlugin/extractUsedIdentifiers';
import * as babel from '@babel/core';

/**
 * Whether the template transform reads `code` at all: it holds an `html`
 * tagged template, or imports `html` from `@pithyjs/core` (an alias included).
 * Any other module skips Babel, so syntax only esbuild handles still builds.
 *
 * @param code - The module source.
 * @returns `true` when the transform parses it.
 */
export function readsTemplates(code: string): boolean {
  return (
    code.includes('html`') ||
    /\bhtml\s*(?:!|\s+as\s+[\w.]+)?[\s)]*`/.test(code) ||
    /import\s*\{[^}]*\bhtml\b[^}]*\}\s*from\s+['"]@pithyjs\/core['"]/.test(code)
  );
}

const DECORATOR_DIALECTS: babel.ParserOptions['plugins'][] = [
  [
    'typescript',
    'decorators-legacy',
    'decoratorAutoAccessors',
    'explicitResourceManagement',
  ],
  [
    'typescript',
    ['decorators', {}],
    'decoratorAutoAccessors',
    'explicitResourceManagement',
  ],
];

const dropTypeOnlyImportEquals = (): babel.PluginObj => ({
  visitor: {
    TSImportEqualsDeclaration(path) {
      if (path.node.importKind === 'type') path.remove();
    },
  },
});

const parsedTo = (err: unknown): number => (err as { pos?: number }).pos ?? -1;

export function transformTypeScriptModule(
  code: string,
  options: Omit<babel.TransformOptions, 'parserOpts'>
): babel.BabelFileResult | null {
  let parseError: unknown;
  for (const plugins of DECORATOR_DIALECTS) {
    try {
      return babel.transformSync(code, {
        ...options,
        plugins: [dropTypeOnlyImportEquals, ...(options.plugins ?? [])],
        parserOpts: {
          sourceType: 'module',
          plugins,
          createParenthesizedExpressions: true,
        },
      });
    } catch (err) {
      if ((err as { code?: string }).code !== 'BABEL_PARSE_ERROR') throw err;
      if (parseError === undefined || parsedTo(err) > parsedTo(parseError))
        parseError = err;
    }
  }
  throw parseError;
}

/** Set on the inline config of the dev server `buildSSG()` renders through. */
export const SSG_SERVER_MARK = '__pithySsg';

/** @codexApi {"parent":"pithy.vite.html-transform-plugin","name":"HtmlTransformPluginOptions","stability":"stable","signature":"interface HtmlTransformPluginOptions"} */
export interface HtmlTransformPluginOptions {
  /** Map of component names to variables they inject into children's scope */
  componentScopes?: ComponentScopesMap;
  /**
   * Enable AOT template compilation. Default: true, except on the dev server
   * `pithy-ssg` renders static pages with, which stays on JIT until B4.
   * `false` renders every template through the runtime compiler (JIT).
   */
  aot?: boolean;
  /** Fail the build if any template falls back to JIT, i.e. any `[pithy:aot:jit-fallback]` report. Default: false. */
  strictAot?: boolean;
}

/**
 * Vite plugin that transforms `html\`\`` tagged templates and literal `html()` calls
 * in `.ts` and compiled `.pithy` modules using Babel.
 *
 * Templates are AOT-compiled in dev and build alike, so dev renders what a
 * build ships. With `aot: false`, tagged templates only get their context
 * injected and render through the runtime compiler.
 * `pithyPlugin()` must be listed before this plugin.
 *
 * @param options - Plugin configuration for AOT mode, strict AOT, and component scopes
 * @returns A Vite plugin that transforms html tagged templates
 *
 * @example
 * ```ts
 * import { htmlTransformPlugin } from '@pithyjs/vite-plugin';
 *
 * export default defineConfig({
 *   plugins: [htmlTransformPlugin({ strictAot: true })],
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.vite.html-transform-plugin","name":"htmlTransformPlugin","stability":"stable","signature":"(options?: HtmlTransformPluginOptions) => PluginOption"} */
export function htmlTransformPlugin(
  options?: HtmlTransformPluginOptions
): PluginOption {
  let resolvedAot = false;
  let sourceMaps = true;
  let lowering: Pick<ESBuildOptions, 'target' | 'supported'> | null = null;

  const plugin = {
    name: 'pithy:html-transform',
    enforce: 'pre' as const,

    configResolved(config: ResolvedConfig) {
      resolvedAot =
        options?.aot ??
        !(config as { [SSG_SERVER_MARK]?: boolean })[SSG_SERVER_MARK];

      sourceMaps = config.command === 'serve' || !!config.build?.sourcemap;

      const { target, supported } = config.esbuild || {};
      lowering = target || supported ? { target, supported } : null;

      const plugins = config.plugins ?? [];
      const sfc = plugins.findIndex(p => p.name === 'vite-plugin-pithy');
      if (sfc !== -1 && sfc > plugins.indexOf(plugin)) {
        throw new Error(
          '[pithy:html-transform] pithyPlugin() must be listed before htmlTransformPlugin(), ' +
            'so .pithy files reach the template transform already compiled.'
        );
      }
    },

    transform(code: string, id: string) {
      // Strip Vite query/hash suffixes (e.g. component.ts?import → component.ts)
      const normalizedId = id.split(/[?#]/, 1)[0];
      // Fast-path: skip files with no pithy tagged templates.
      // Check for html` (common case) or aliased html import from @pithyjs/core.
      const isPithy = normalizedId.endsWith('.pithy');
      if (!normalizedId.endsWith('.ts') && !isPithy) return;
      const reads = readsTemplates(code);
      if (!reads && !(isPithy && lowering)) return;
      if (!reads) return lowerPithy(code, null, normalizedId);

      const babelPluginOptions: PithyBabelPluginOptions = {
        componentScopes: options?.componentScopes,
        aot: resolvedAot,
        strictAot: options?.strictAot,
        filename: normalizedId,
      };

      const result = transformTypeScriptModule(code, {
        filename: normalizedId,
        plugins: [() => pithyBabelPlugin(babelPluginOptions)],
        configFile: false,
        sourceMaps,
      });

      const transformed = {
        code: result?.code ?? code,
        map: result?.map ?? null,
      };
      return isPithy && lowering
        ? lowerPithy(transformed.code, transformed.map, normalizedId)
        : transformed;
    },
  };

  async function lowerPithy(
    code: string,
    map: babel.BabelFileResult['map'] | null,
    id: string
  ) {
    const { transformWithEsbuild } = await import('vite');
    const lowered = await transformWithEsbuild(
      code,
      id,
      {
        loader: 'js',
        target: lowering?.target,
        supported: {
          'dynamic-import': true,
          'import-meta': true,
          ...lowering?.supported,
        },
        sourcemap: sourceMaps,
      },
      map ?? undefined
    );
    return { code: lowered.code, map: lowered.map };
  }

  return plugin;
}
