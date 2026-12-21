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
import type { Plugin, HmrContext, ResolvedConfig } from 'vite';
import {
  compileTs,
  hookEnvironment,
  moduleFile,
  wantsSourceMap,
} from '../viteTransform';

/**
 * Vite plugin to support `.pithy` single-file components (SFC).
 *
 * - Transforms `.pithy` files into compiled JavaScript modules, compiling the
 *   generated TypeScript as Vite compiles a `.ts` file. When
 *   `htmlTransformPlugin()` follows, it gets the TypeScript and compiles it after
 *   the template pass.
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
  let config: ResolvedConfig | undefined;
  let watcher: unknown;
  let templatePassFollows = false;
  return {
    name: 'vite-plugin-pithy',
    enforce: 'pre', // Run early before other plugins

    configResolved(resolved) {
      config = resolved;
      templatePassFollows = resolved.plugins.some(
        p => p.name === 'pithy:html-transform'
      );
    },

    configureServer(server) {
      watcher = server.watcher;
    },

    /**
     * Transforms a `.pithy` file into a compiled module.
     *
     * @param code - Raw source code of the `.pithy` file
     * @param id - Full path or virtual ID of the file
     * @returns The module, as TypeScript when `htmlTransformPlugin()` follows
     */
    async transform(code: string, id: string) {
      if (!moduleFile(id).endsWith('.pithy')) return;
      const ts = compilePithyToTs(code, id);
      // Vite 6+ filters plugins per environment (`applyToEnvironment`).
      const env = hookEnvironment(this);
      const paired = env?.plugins
        ? env.plugins.some(p => p.name === 'pithy:html-transform')
        : templatePassFollows;
      if (paired) {
        const map = wantsSourceMap(env, config)
          ? identityMap(ts, moduleFile(id))
          : null;
        return { code: ts, map };
      }
      return compileTs(ts, id, {
        config,
        watcher,
        sourcemap: wantsSourceMap(env, config),
      });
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
 * A map from `code` to itself, embedding it as the source. Without it the later
 * maps would be read against the `.pithy` file's lines.
 */
function identityMap(code: string, file: string) {
  let srcLine = 0;
  let srcCol = 0;
  const mappings = code
    .split('\n')
    .map((line, i) => {
      let genCol = 0;
      const segments: string[] = [];
      for (const { index: col } of line.matchAll(/[\w$]+|\S/g)) {
        segments.push(
          vlq(col - genCol) + vlq(0) + vlq(i - srcLine) + vlq(col - srcCol)
        );
        genCol = srcCol = col;
        srcLine = i;
      }
      return segments.join(',');
    })
    .join(';');
  return {
    version: 3,
    sources: [file],
    sourcesContent: [code],
    names: [],
    mappings,
  };
}

const BASE64 =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function vlq(n: number): string {
  let v = n < 0 ? (-n << 1) | 1 : n << 1;
  let out = '';
  do {
    const digit = v & 31;
    v >>>= 5;
    out += BASE64[digit | (v ? 32 : 0)];
  } while (v);
  return out;
}

/** The TypeScript module a `.pithy` file compiles to. */
export function compilePithyToTs(code: string, id: string): string {
  const filePath = moduleFile(id);
  return compileToModule(parsePithyFile(code), {
    filename: path.basename(filePath),
    scopeId: generateScopeId(filePath),
  });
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
