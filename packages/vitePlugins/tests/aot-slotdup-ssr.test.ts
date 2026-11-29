import { describe, it, expect, vi, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createServer,
  createServerModuleRunner,
  type ViteDevServer,
} from 'vite';

vi.mock('@babel/traverse', async importOriginal => {
  const mod: any = await importOriginal();
  const traverseFn = mod.default ?? mod;
  return { ...mod, default: { default: traverseFn } };
});

import { htmlTransformPlugin } from '../src/htmlTransform/htmlTransform';

// BUG-185: Vite's SSR runner checks named exports only for externalized
// modules, so an inlined old core reads `__slotDup` as undefined.

const RECEIVER = `export const R = () => html\`<section><slot><i>first</i></slot><hr><slot><i>second</i></slot></section>\`;
`;

let dir: string;
let server: ViteDevServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
  rmSync(dir, { recursive: true, force: true });
});

async function load(entry: string, core: string) {
  dir = mkdtempSync(join(tmpdir(), 'pithy-slotdup-'));
  writeFileSync(join(dir, 'core.js'), core);
  writeFileSync(join(dir, 'entry.ts'), entry);
  server = await createServer({
    root: dir,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, ws: false },
    resolve: {
      alias: {
        '@pithyjs/core/runtime/applyBindings': join(dir, 'core.js'),
      },
    },
    plugins: [htmlTransformPlugin({ aot: true })],
  });
  const runner = createServerModuleRunner(server.environments.ssr, {
    hmr: false,
  });
  return runner.import(join(dir, 'entry.ts'));
}

const OLD_CORE = 'export function __applyBindings() { return {}; }\n';
const NEW_CORE = OLD_CORE + 'export const __slotDup = true;\n';

describe('duplicate-slot runtime contract under the SSR module runner', () => {
  it('throws on load against an inlined core without __slotDup', async () => {
    await expect(load(RECEIVER, OLD_CORE)).rejects.toThrow(
      /compiled for a newer @pithyjs\/core/
    );
  });

  it('loads against a core with __slotDup', async () => {
    const mod = await load(RECEIVER, NEW_CORE);
    expect(typeof mod.R).toBe('function');
  });

  it('does not check the marker without a duplicate slot', async () => {
    const mod = await load(
      'export const p = () => html`<p>x</p>`;\n',
      OLD_CORE
    );
    expect(typeof mod.p).toBe('function');
  });
});
