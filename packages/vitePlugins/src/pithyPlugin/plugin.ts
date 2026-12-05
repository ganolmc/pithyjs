/** @codex
{
  "id": "pithy.vite.plugin",
  "title": "Vite Pithy Plugin",
  "category": "plugin",
  "description": "Vite plugin that transforms .pithy single-file components into compiled TypeScript modules with HMR support.",
  "since": "0.0.1",
  "stability": "stable",
  "testing": {
    "unit": { "required": true, "covered": false },
    "integration": { "required": true, "covered": false },
    "e2e": { "required": false, "covered": false }
  },
  "limitations": [
    {
      "id": "hmr-resets-signal-state",
      "severity": "low",
      "title": "Editing a component during development resets its signal state, so values such as counters start over."
    }
  ]
}
*/

import path from 'path';
import { compileToModule, parsePithyFile } from '@pithyjs/compiler';
import { transformWithEsbuild, type Plugin, type HmrContext } from 'vite';

/**
 * Vite plugin to support `.pithy` single-file components (SFC).
 *
 * - Transforms `.pithy` files into compiled JavaScript modules (the generated
 *   TypeScript is transpiled to JS via esbuild before being returned).
 * - Automatically scopes styles and templates.
 * - Supports hot module replacement (HMR) for faster development.
 *
 * @returns A Vite plugin that handles .pithy file transformation and HMR
 *
 * @example
 * ```ts
 * import { pithyPlugin } from '@pithyjs/vite-plugin';
 *
 * export default defineConfig({
 *   plugins: [pithyPlugin()],
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.vite.plugin","name":"pithyPlugin","stability":"stable","signature":"() => Plugin"} */
export function pithyPlugin(): Plugin {
  return {
    name: 'vite-plugin-pithy',
    enforce: 'pre', // Run early before other plugins

    /**
     * Transforms a `.pithy` file into a compiled JavaScript module: the compiler
     * emits a TypeScript module, which is transpiled to JS via esbuild here.
     *
     * @param code - Raw source code of the `.pithy` file
     * @param id - Full path or virtual ID of the file
     * @returns Compiled JavaScript code and a source map
     */
    async transform(code: string, id: string) {
      // Vite appends query suffixes to ids (e.g. `.pithy?import`, `.pithy?v=…`). Match
      // and derive the filename/scope id from the bare path (before the `?`) so
      // `.pithy` modules are always transformed and the scope id is stable across
      // reloads. `#` is left intact — module ids carry queries, not URL fragments, and
      // `#` can be a legitimate path character.
      if (!id.split('?', 1)[0].endsWith('.pithy')) return;
      return compilePithyModule(code, id);
    },

    /**
     * Handles hot module replacement (HMR) for `.pithy` files.
     *
     * Invalidates the module graph so Vite reloads updated components automatically.
     *
     * @param ctx - Vite HMR context
     */
    handleHotUpdate(ctx: HmrContext): void {
      if (ctx.file.endsWith('.pithy')) {
        for (const mod of ctx.modules) {
          ctx.server.moduleGraph.invalidateModule(mod);
        }
      }
    },
  };
}

/**
 * Compiles a `.pithy` file to the JavaScript module the rest of the chain sees.
 *
 * @param code - The `.pithy` source.
 * @param id - Its module id; a Vite query suffix is ignored.
 * @param tsconfigRaw - esbuild tsconfig JSON, in place of the file lookup.
 * @returns The JavaScript module and its source map.
 */
export async function compilePithyModule(
  code: string,
  id: string,
  tsconfigRaw?: string
): Promise<{
  code: string;
  map: Awaited<ReturnType<typeof transformWithEsbuild>>['map'];
}> {
  const filePath = id.split('?', 1)[0];
  const parsed = parsePithyFile(code);
  const filename = path.basename(filePath);
  const scopeId = generateScopeId(filePath);
  // The <script lang="ts"> body may hold TS-only syntax and Vite's esbuild pass
  // does not run on `.pithy` ids, so transpile the generated module here.
  const tsCode = compileToModule(parsed, { filename, scopeId });
  const { code: jsCode, map } = await transformWithEsbuild(tsCode, id, {
    loader: 'ts',
    ...(tsconfigRaw === undefined ? {} : { tsconfigRaw }),
  });
  return { code: jsCode, map };
}

/**
 * Generates a short, per-file-unique scope ID from a file path.
 *
 * Uses a djb2 hash of the WHOLE path rather than a base64 prefix: sibling files
 * share a long common path prefix, so slicing the first base64 chars produced
 * identical IDs for every component — making their scoped styles collide. The hash
 * spreads across the full path, and base36 keeps the id lowercase (the runtime
 * lowercases the `data-scope-<id>` attribute name, so the CSS must match).
 *
 * Example: "src/components/Button.pithy" → "pithy-1a2b3c"
 *
 * @param filepath - Full file path
 * @returns A short scope ID like `pithy-abc123`
 */
function generateScopeId(filepath: string): string {
  let hash = 5381;
  for (let i = 0; i < filepath.length; i++) {
    hash = (((hash << 5) + hash) ^ filepath.charCodeAt(i)) >>> 0;
  }
  return 'pithy-' + hash.toString(36);
}
