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
import {
  transformTemplates,
  type ComponentScopesMap,
  type TransformTemplatesResult,
} from '@pithyjs/template-transform';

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
      const isPithy = normalizedId.endsWith('.pithy');
      if (!normalizedId.endsWith('.ts') && !isPithy) return;
      const transformed = transformTemplates(code, normalizedId, {
        componentScopes: options?.componentScopes,
        aot: resolvedAot,
        strictAot: options?.strictAot,
        sourceMaps,
      });
      if (!(isPithy && lowering)) return transformed ?? undefined;
      return transformed
        ? lowerPithy(transformed.code, transformed.map, normalizedId)
        : lowerPithy(code, null, normalizedId);
    },
  };

  async function lowerPithy(
    code: string,
    map: TransformTemplatesResult['map'],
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
