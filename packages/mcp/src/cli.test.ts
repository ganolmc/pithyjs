import { spawn, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { beforeAll, describe, expect, it } from 'vitest';

import { PACKAGE_DIR, REPO_ROOT } from './test-support/repo.js';

const CLI = join(PACKAGE_DIR, 'dist/cli.js');

beforeAll(() => {
  if (
    !existsSync(CLI) ||
    !existsSync(join(PACKAGE_DIR, 'dist/snapshot.json'))
  ) {
    throw new Error(
      'dist/ is not built. Run `pnpm --filter @pithyjs/mcp build` first.'
    );
  }
});

async function withClient<T>(
  args: string[],
  run: (c: Client) => Promise<T>,
  env?: Record<string, string>,
  cwd = tmpdir()
) {
  const client = new Client({ name: 'cli-test', version: '0.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [CLI, ...args],
      cwd,
      stderr: 'pipe',
      ...(env
        ? { env: { ...(process.env as Record<string, string>), ...env } }
        : {}),
    })
  );
  try {
    return await run(client);
  } finally {
    await client.close();
  }
}

describe('pithy-mcp bin', () => {
  // @codex:example pithy.mcp.cli
  it('initializes over stdio and lists tools from the bundled snapshot', async () => {
    const [tools, privateEntry] = await withClient(
      [],
      async c =>
        [
          (await c.listTools()).tools,
          JSON.parse(
            (
              (await c.callTool({
                name: 'get_api',
                arguments: { query: 'pithy.server.middleware' },
              })) as {
                content: Array<{ text: string }>;
              }
            ).content[0].text
          ),
        ] as const
    );
    expect(tools.map(t => t.name)).toContain('get_api');
    expect(tools).toHaveLength(10);
    expect(privateEntry.found).toBe(false);
  });

  it('appends a usage line per call when PITHY_MCP_LOG is set', async () => {
    const log = join(mkdtempSync(join(tmpdir(), 'pithy-mcp-')), 'usage.jsonl');
    await withClient(
      ['--source=repo', '--root', REPO_ROOT],
      async c => {
        await c.callTool({ name: 'get_api', arguments: { query: 'signal' } });
        await c.callTool({
          name: 'get_tokens',
          arguments: { category: 'nope' },
        });
      },
      { PITHY_MCP_LOG: log }
    );
    const lines = readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map(l => JSON.parse(l));
    expect(lines.map(l => [l.tool, l.outcome, l.mode])).toEqual([
      ['get_api', 'found', 'repo'],
      ['get_tokens', 'not-found', 'repo'],
    ]);
  });

  it('logs nothing, and writes no file named off, for PITHY_MCP_LOG=off', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pithy-mcp-off-'));
    await withClient(
      ['--source=repo', '--root', REPO_ROOT],
      c => c.callTool({ name: 'get_api', arguments: { query: 'signal' } }),
      { PITHY_MCP_LOG: 'off' },
      dir
    );
    expect(readdirSync(dir)).toEqual([]);
  });

  it('writes only JSON-RPC to stdout', async () => {
    const child = spawn(process.execPath, [CLI], { cwd: tmpdir() });
    let out = '';
    child.stdout.on('data', d => (out += d));
    const send = (m: object) => child.stdin.write(`${JSON.stringify(m)}\n`);
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 't', version: '0' },
      },
    });
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'validate_template',
        arguments: {
          code: "import { html } from '@pithyjs/core';\nimport { Text } from '@pithyjs/ui-kit';\nexport const v = () => html`<Text as=\"strong\" />`;",
        },
      },
    });
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(
        () => reject(new Error(`timed out; stdout so far: ${out}`)),
        20000
      );
      child.stdout.on('data', () => {
        if (out.split('\n').filter(Boolean).length >= 2) {
          clearTimeout(t);
          resolve();
        }
      });
    });
    child.kill();
    const lines = out.split('\n').filter(Boolean);
    expect(lines.map(l => JSON.parse(l).id)).toEqual([1, 2]);
    expect(
      JSON.parse(JSON.parse(lines[1]).result.content[0].text).findings
    ).toHaveLength(1);
  });

  it('serves private packages in repo mode', async () => {
    const hits = await withClient(
      ['--source=repo', '--root', REPO_ROOT],
      async c => {
        const r = (await c.callTool({
          name: 'get_api',
          arguments: { query: 'pithy.server.middleware' },
        })) as {
          content: Array<{ text: string }>;
        };
        return JSON.parse(r.content[0].text);
      }
    );
    expect(hits.found).toBe(true);
  });

  it('exits non-zero with a message when repo mode finds no checkout', () => {
    const r = spawnSync(process.execPath, [CLI, '--source', 'repo'], {
      cwd: tmpdir(),
      encoding: 'utf8',
    });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/codex\.index\.json/);
    expect(r.stdout).toBe('');
  });

  it('warns on stderr at startup when the installed skills describe another release line', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pithy-mcp-skew-'));
    mkdirSync(join(dir, 'node_modules/@pithyjs/core'), { recursive: true });
    writeFileSync(
      join(dir, 'node_modules/@pithyjs/core/package.json'),
      JSON.stringify({ name: '@pithyjs/core', version: '0.9.0' })
    );
    mkdirSync(join(dir, '.claude/skills'), { recursive: true });
    writeFileSync(
      join(dir, '.claude/skills/pithyjs-skills.json'),
      JSON.stringify({ versions: { '@pithyjs/core': '0.1.0-beta.23' } })
    );
    const child = spawn(process.execPath, [CLI], { cwd: dir });
    let err = '';
    let out = '';
    child.stderr.on('data', d => (err += d));
    child.stdout.on('data', d => (out += d));
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(
        () => reject(new Error(`timed out; stderr so far: ${err}`)),
        20000
      );
      child.stderr.on('data', () => {
        if (/skills install/.test(err) && /ready/.test(err)) {
          clearTimeout(t);
          resolve();
        }
      });
    });
    child.kill();
    expect(err).toMatch(/@pithyjs\/core 0\.1\.0-beta\.23/);
    expect(out).toBe('');
  });

  describe('skills', () => {
    const projectWith = (version: string) => {
      const dir = mkdtempSync(join(tmpdir(), 'pithy-mcp-skills-'));
      mkdirSync(join(dir, 'node_modules/@pithyjs/core'), { recursive: true });
      writeFileSync(
        join(dir, 'node_modules/@pithyjs/core/package.json'),
        JSON.stringify({ name: '@pithyjs/core', version })
      );
      return dir;
    };
    const bundled = JSON.parse(
      readFileSync(join(PACKAGE_DIR, 'dist/skills/pithyjs-skills.json'), 'utf8')
    ).versions as Record<string, string>;

    it('installs the bundled skills into --dir', () => {
      const dir = projectWith(bundled['@pithyjs/core']);
      const r = spawnSync(
        process.execPath,
        [CLI, 'skills', 'install', '--dir', dir],
        { encoding: 'utf8', cwd: tmpdir() }
      );
      expect(r.status).toBe(0);
      expect(readdirSync(join(dir, '.claude/skills')).sort()).toEqual(
        readdirSync(join(PACKAGE_DIR, 'dist/skills')).sort()
      );
    });

    it('installs into the working directory by default', () => {
      const dir = projectWith(bundled['@pithyjs/core']);
      const r = spawnSync(process.execPath, [CLI, 'skills', 'install'], {
        encoding: 'utf8',
        cwd: dir,
      });
      expect(r.status).toBe(0);
      expect(existsSync(join(dir, '.claude/skills/pithyjs-skills.json'))).toBe(
        true
      );
    });

    it('refuses another release line unless forced', () => {
      const dir = projectWith('9.9.0');
      const r = spawnSync(
        process.execPath,
        [CLI, 'skills', 'install', '--dir', dir],
        { encoding: 'utf8' }
      );
      expect(r.status).toBe(1);
      expect(r.stderr).toMatch(/9\.9\.0/);
      expect(existsSync(join(dir, '.claude'))).toBe(false);
      const forced = spawnSync(
        process.execPath,
        [CLI, 'skills', 'install', '--dir', dir, '--force'],
        { encoding: 'utf8' }
      );
      expect(forced.status).toBe(0);
      expect(existsSync(join(dir, '.claude/skills/pithyjs-skills.json'))).toBe(
        true
      );
    });

    it('prints usage and exits 2 without a known subcommand', () => {
      for (const args of [['skills'], ['skills', 'uninstall']]) {
        const r = spawnSync(process.execPath, [CLI, ...args], {
          encoding: 'utf8',
          cwd: tmpdir(),
        });
        expect(r.status).toBe(2);
        expect(r.stderr).toMatch(/skills install/);
      }
    });
  });

  it('rejects an unknown flag', () => {
    const r = spawnSync(process.execPath, [CLI, '--sauce=repo'], {
      encoding: 'utf8',
    });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/--sauce/);
  });
});
