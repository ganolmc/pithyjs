/** @codex
{
  "id": "pithy.vite-plugin-icons",
  "title": "Vite Plugin for Icon Sprite Generation",
  "category": "plugin",
  "description": "SVG icon sprite generation plugin with optimization, HMR, and virtual module output.",
  "since": "0.0.1",
  "stability": "stable",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "iconsPlugin.test.ts" },
    "integration": { "required": false, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import type { Plugin, ResolvedConfig } from 'vite';
import { readFileSync, readdirSync } from 'fs';
import { join, basename, dirname, extname, resolve } from 'path';
import { optimizeIcon, generateSprite, type OptimizedIcon } from './optimize';
import {
  VIRTUAL_MODULE_ID,
  RESOLVED_VIRTUAL_MODULE_ID,
  SPRITE_CONTENT_MODULE_ID,
  RESOLVED_SPRITE_CONTENT_MODULE_ID,
  resolveOptions,
  type PithyIconsOptions,
  type SpriteIconMeta,
} from './types';

/**
 * Vite plugin for SVG icon sprite generation.
 *
 * Scans an icons directory, optimizes SVGs (strip metadata, enforce
 * `currentColor`), and generates:
 * - An SVG sprite asset (emitted as a Rollup asset in build, served in dev)
 * - A `virtual:pithy-icons` module exporting `SPRITE_URL`, `ICON_NAMES`,
 *   and `ICON_META` for runtime registration
 * - A `virtual:pithy-icons/sprite` module exporting `SPRITE_CONTENT` — the
 *   sprite text itself, so static export can inline the symbols a page uses
 *   instead of referencing a file it never ships
 *
 * @example
 * ```ts
 * // vite.config.ts
 * import { pithyIcons } from '@pithyjs/vite-plugin';
 *
 * export default defineConfig({
 *   plugins: [
 *     pithyIcons({ dir: 'src/icons' })
 *   ]
 * });
 * ```
 *
 * @example
 * ```ts
 * // main.ts — register icons at app startup
 * import { SPRITE_URL, ICON_NAMES, ICON_META } from "virtual:pithy-icons";
 * import { registerIconSprite } from "@pithyjs/ui-kit/icons";
 * registerIconSprite(SPRITE_URL, ICON_NAMES, ICON_META);
 * ```
 */
/** @codexApi {"parent":"pithy.vite-plugin-icons","name":"pithyIcons","stability":"stable","signature":"(options?: PithyIconsOptions) => Plugin"} */
export function pithyIcons(options: PithyIconsOptions = {}): Plugin {
  const resolved = resolveOptions(options);

  let config: ResolvedConfig;
  let iconsDir: string;
  let cachedIcons: OptimizedIcon[] | null = null;
  let spriteContent: string | null = null;
  let emittedAssetId: string | null = null;

  /** Dev-mode sprite serving path (computed from base config) */
  let devSpritePath: string;

  function log(...args: unknown[]): void {
    if (resolved.debug) {
      console.log('[pithy:icons]', ...args);
    }
  }

  /**
   * Scan the icons directory and optimize all SVG files.
   */
  function scanIcons(): OptimizedIcon[] {
    if (cachedIcons) return cachedIcons;

    const icons: OptimizedIcon[] = [];

    let entries: import('fs').Dirent[];
    try {
      entries = readdirSync(iconsDir, {
        withFileTypes: true,
        encoding: 'utf-8',
      });
    } catch {
      log(`Icons directory not found: ${iconsDir}`);
      cachedIcons = icons;
      spriteContent = generateSprite(icons);
      return icons;
    }

    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = extname(entry.name).toLowerCase();
      if (ext !== '.svg') continue;

      const name = basename(entry.name, ext);
      const filePath = join(iconsDir, entry.name);

      try {
        const raw = readFileSync(filePath, 'utf-8');
        const icon = optimizeIcon(raw, name, {
          prefix: resolved.prefix,
          enforceCurrentColor: resolved.enforceCurrentColor,
        });
        icons.push(icon);
      } catch (err) {
        console.warn(
          `[pithy:icons] Failed to process ${entry.name}:`,
          err instanceof Error ? err.message : err
        );
      }
    }

    icons.sort((a, b) => a.id.localeCompare(b.id));
    cachedIcons = icons;
    spriteContent = generateSprite(icons);

    log(`Scanned ${icons.length} icons from ${iconsDir}`);
    return icons;
  }

  /**
   * Generate the virtual module code.
   */
  function generateVirtualModule(icons: OptimizedIcon[]): string {
    const names = icons.map(i => i.id);
    const meta: Record<string, SpriteIconMeta> = {};
    for (const icon of icons) {
      meta[icon.id] = { viewBox: icon.viewBox, tags: icon.tags };
    }

    // In dev mode, serve the sprite inline via a data URL or a custom route.
    // In build mode, reference the emitted asset.
    const isBuild = config.command === 'build';

    if (isBuild && emittedAssetId) {
      // Rollup asset reference — resolved at bundle time
      return [
        `export const SPRITE_URL = import.meta.ROLLUP_FILE_URL_${emittedAssetId};`,
        `export const ICON_NAMES = ${JSON.stringify(names)};`,
        `export const ICON_META = ${JSON.stringify(meta)};`,
      ].join('\n');
    }

    // Dev mode: serve sprite from a virtual URL (uses pre-computed devSpritePath)
    // HMR: self-accept and re-register the sprite so the runtime registry stays
    // in sync when icon files are added/changed/removed during development.
    return [
      `export const SPRITE_URL = ${JSON.stringify(devSpritePath)};`,
      `export const ICON_NAMES = ${JSON.stringify(names)};`,
      `export const ICON_META = ${JSON.stringify(meta)};`,
      `if (import.meta.hot) {`,
      `  import.meta.hot.accept((newModule) => {`,
      `    if (newModule) {`,
      `      import("@pithyjs/ui-kit/icons").then(({ registerIconSprite }) => {`,
      `        registerIconSprite(newModule.SPRITE_URL, newModule.ICON_NAMES, newModule.ICON_META);`,
      `      });`,
      `    }`,
      `  });`,
      `}`,
    ].join('\n');
  }

  return {
    name: 'pithy:icons',

    configResolved(resolvedConfig) {
      config = resolvedConfig;
      iconsDir = resolve(config.root, resolved.dir);
      // Compute dev sprite path from base config (used by both virtual module and middleware)
      let base = config.base ?? '/';
      // Normalize relative bases (e.g. "./") and empty strings to "/"
      if (base === './' || base === '.' || base === '') base = '/';
      const normalizedBase = base.endsWith('/') ? base.slice(0, -1) : base;
      devSpritePath = `${normalizedBase}/@pithy-icons-sprite.svg`;
      log('Plugin initialized, icons dir:', iconsDir);
    },

    buildStart() {
      // Invalidate cache on each build
      cachedIcons = null;
      spriteContent = null;
      emittedAssetId = null;

      scanIcons();

      // In build mode, emit the sprite as an asset
      if (config.command === 'build' && spriteContent) {
        emittedAssetId = this.emitFile({
          type: 'asset',
          name: 'icons-sprite.svg',
          source: spriteContent,
        });
        log('Emitted sprite asset:', emittedAssetId);
      }
    },

    resolveId(id) {
      if (id === VIRTUAL_MODULE_ID) {
        return RESOLVED_VIRTUAL_MODULE_ID;
      }
      if (id === SPRITE_CONTENT_MODULE_ID) {
        return RESOLVED_SPRITE_CONTENT_MODULE_ID;
      }
      return null;
    },

    load(id) {
      if (id === RESOLVED_VIRTUAL_MODULE_ID) {
        const icons = scanIcons();
        return generateVirtualModule(icons);
      }
      if (id === RESOLVED_SPRITE_CONTENT_MODULE_ID) {
        const icons = scanIcons();
        const content = spriteContent ?? generateSprite(icons);
        return `export const SPRITE_CONTENT = ${JSON.stringify(content)};`;
      }
      return null;
    },

    configureServer(server) {
      // Serve the sprite SVG in dev mode (matches devSpritePath which respects base config)
      server.middlewares.use((req, res, next) => {
        const pathname = req.url?.split('?')[0];
        if (pathname === devSpritePath) {
          const icons = scanIcons();
          const content = spriteContent ?? generateSprite(icons);
          res.setHeader('Content-Type', 'image/svg+xml');
          res.setHeader('Cache-Control', 'no-cache');
          res.end(content);
          return;
        }
        next();
      });

      // Watch the icons directory for changes
      server.watcher.add(iconsDir);
      server.watcher.on('all', (event, filePath) => {
        if (resolve(dirname(filePath)) !== resolve(iconsDir)) return;
        if (!filePath.endsWith('.svg')) return;
        if (!['add', 'change', 'unlink'].includes(event)) return;

        log(`Icon ${event}: ${basename(filePath)}`);

        // Invalidate cache
        cachedIcons = null;
        spriteContent = null;

        // Invalidate the virtual module so re-imports get fresh data
        const mod = server.moduleGraph.getModuleById(
          RESOLVED_VIRTUAL_MODULE_ID
        );
        if (mod) {
          server.moduleGraph.invalidateModule(mod);
          // Send a module update so Vite's HMR pipeline picks up the change.
          // Use the module's actual URL from the module graph (not the bare virtual ID)
          // so Vite's client-side HMR can match the update to the imported module.
          const modUrl = mod.url ?? `/${VIRTUAL_MODULE_ID}`;
          server.ws.send({
            type: 'update',
            updates: [
              {
                type: 'js-update',
                path: modUrl,
                acceptedPath: modUrl,
                timestamp: Date.now(),
              },
            ],
          });
        }
      });
    },
  };
}
