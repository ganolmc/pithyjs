// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  createLogger,
  createServer,
  type Plugin,
  type ViteDevServer,
} from 'vite';
import { clearSpriteForSsg, loadSpriteForSsg } from '../sprite-ssg.js';
import { ssgServerConfig } from '../vite-ssg.js';

describe('sprite loading on a real Vite server', () => {
  let root: string;
  let vite: ViteDevServer | undefined;
  let errors: string[];

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'pithy-sprite-ssg-'));
    errors = [];
  });

  afterEach(async () => {
    await vite?.close();
    vite = undefined;
    fs.rmSync(root, { recursive: true, force: true });
  });

  async function serve(plugins: Plugin[] = []): Promise<ViteDevServer> {
    const customLogger = createLogger('silent');
    customLogger.error = message => void errors.push(message);
    vite = await createServer({
      ...ssgServerConfig(root),
      // A dev server already on the HMR port would log an error here.
      server: { middlewareMode: true, hmr: false, ws: false },
      configFile: false,
      customLogger,
      plugins,
    });
    return vite;
  }

  const iconsPlugin = (load: () => string): Plugin => ({
    name: 'test-icons',
    resolveId: (id, _importer, { ssr }) =>
      ssr && id === 'virtual:pithy-icons' ? `\0${id}` : undefined,
    load: id => (id === '\0virtual:pithy-icons' ? load() : undefined),
  });

  it('logs no error for an app without pithyIcons() or the UI Kit', async () => {
    const server = await serve();
    const { logger } = server.environments.ssr;
    const logError = logger.error;

    expect((await loadSpriteForSsg(server)).symbols.size).toBe(0);
    await clearSpriteForSsg(server);

    expect(errors).toEqual([]);
    expect(logger.error).toBe(logError);
  });

  it('still logs the error of an icons module that is registered but broken', async () => {
    const server = await serve([
      iconsPlugin(() => {
        throw new Error('bad svg');
      }),
    ]);

    expect((await loadSpriteForSsg(server)).symbols.size).toBe(0);

    expect(errors.join('\n')).toContain('bad svg');
  });

  const loadOnlyPlugin = (
    sprite: () => string,
    resolveId?: Plugin['resolveId']
  ): Plugin => ({
    name: 'test-load-only-icons',
    resolveId,
    load(id) {
      if (id === 'virtual:pithy-icons') {
        return `export const SPRITE_URL = '/s.svg'; export const ICON_NAMES = ['check'];`;
      }
      if (id === 'virtual:pithy-icons/sprite') return sprite();
      if (id === '\0registry') {
        return `export const urls = [];
          export const registerIconSprite = url => void urls.push(url);
          export const clearIconRegistry = () => void (urls.length = 0);`;
      }
    },
  });

  const SPRITE_MODULE = `export const SPRITE_CONTENT = '<svg><symbol id="check" viewBox="0 0 1 1"><path d="M0 0"/></symbol></svg>';`;

  it('loads icons that a plugin serves without resolving them', async () => {
    const server = await serve([loadOnlyPlugin(() => SPRITE_MODULE)]);

    const { symbols } = await loadSpriteForSsg(server);

    expect([...symbols.keys()]).toEqual(['check']);
    expect(errors).toEqual([]);
  });

  it('logs the error of an unresolved module whose load hook throws', async () => {
    let calls = 0;
    const server = await serve([
      loadOnlyPlugin(() => {
        calls++;
        throw new Error('bad sprite');
      }),
    ]);

    expect((await loadSpriteForSsg(server)).symbols.size).toBe(0);

    expect(errors.join('\n')).toContain('bad sprite');
    expect(calls).toBe(1);
  });

  it('logs a missing file that an icons plugin asks for', async () => {
    const server: ViteDevServer = await serve([
      {
        name: 'test-manifest-icons',
        async load(id) {
          if (id !== 'virtual:pithy-icons') return;
          await server.environments.ssr.transformRequest('/src/generated.js');
          return `export const ICON_NAMES = ['check'];`;
        },
      },
    ]);

    expect((await loadSpriteForSsg(server)).symbols.size).toBe(0);

    expect(errors.join('\n')).toContain('/src/generated.js');
  });

  it('resolves each module once', async () => {
    const resolved = new Set<string>();
    const server = await serve([
      loadOnlyPlugin(
        () => SPRITE_MODULE,
        id => {
          if (resolved.has(id)) return '\0gone';
          resolved.add(id);
        }
      ),
    ]);

    expect((await loadSpriteForSsg(server)).symbols.size).toBe(1);
  });

  it('clears the registry it wrote to when a later lookup fails', async () => {
    let broken = false;
    const server = await serve([
      loadOnlyPlugin(
        () => SPRITE_MODULE,
        id => {
          if (id !== '@pithyjs/ui-kit/icons') return;
          if (broken) throw new Error('lookup failed');
          return '\0registry';
        }
      ),
    ]);
    const registry = await server.ssrLoadModule('@pithyjs/ui-kit/icons');
    await loadSpriteForSsg(server);
    expect(registry.urls).toEqual(['/s.svg']);

    broken = true;
    server.moduleGraph.invalidateAll();
    await clearSpriteForSsg(server);

    expect(registry.urls).toEqual([]);
  });
});
