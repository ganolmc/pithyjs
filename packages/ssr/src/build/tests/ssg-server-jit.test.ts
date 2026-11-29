// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createServer, type InlineConfig } from 'vite';
import {
  htmlTransformPlugin,
  SSG_SERVER_MARK,
} from '../../../../vitePlugins/src/htmlTransform/htmlTransform';
import { ssgServerConfig } from '../vite-ssg.js';

// pithy-ssg renders with JIT until B4 (docs/jit-aot/b2-dev-aot-default.md, F9).
describe('the dev server buildSSG() renders through', () => {
  let root: string;

  beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'pithy-ssg-jit-'));
    fs.writeFileSync(
      path.join(root, 'page.ts'),
      "import { html } from '@pithyjs/core';\nexport default () => html`<p>hi</p>`;\n"
    );
  });

  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

  async function transformPage(config: InlineConfig): Promise<string> {
    const vite = await createServer({
      ...config,
      configFile: false,
      logLevel: 'silent',
      plugins: [htmlTransformPlugin()],
    });
    try {
      const result = await vite.transformRequest('/page.ts', { ssr: true });
      return result?.code ?? '';
    } finally {
      await vite.close();
    }
  }

  // @codex:example pithy.ssr.build.vite-ssg
  it('renders templates with JIT', async () => {
    const code = await transformPage(ssgServerConfig(root));

    expect(code).toMatch(/\bhtml\)?\(`<p>hi<\/p>`/);
    expect(code).not.toContain('function __f_');
  });

  it('would render with AOT without the mark', async () => {
    const code = await transformPage({
      ...ssgServerConfig(root),
      [SSG_SERVER_MARK]: undefined,
    } as InlineConfig);

    expect(code).toContain('function __f_');
  });
});
