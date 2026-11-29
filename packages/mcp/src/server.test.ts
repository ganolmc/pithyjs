import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';

import { connectPithyServer, createPithyServer, TOOL_NAMES } from './server.js';
import { repoKnowledge } from './test-support/repo.js';

const clients: Client[] = [];
afterEach(async () => {
  await Promise.all(clients.splice(0).map(c => c.close()));
});

async function connect() {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await connectPithyServer(
    createPithyServer(await repoKnowledge('public')),
    serverSide
  );
  const client = new Client({ name: 'test', version: '0.0.0' });
  await client.connect(clientSide);
  clients.push(client);
  return client;
}

type Text = {
  content: Array<{ type: string; text: string }>;
  isError?: boolean;
};
const call = async (
  client: Client,
  name: string,
  args: Record<string, unknown>
) => {
  const r = (await client.callTool({ name, arguments: args })) as Text;
  return { isError: r.isError ?? false, body: JSON.parse(r.content[0].text) };
};

describe('pithy MCP server', () => {
  // @codex:example pithy.mcp.server
  it('lists the ten tools with JSON input schemas', async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map(t => t.name).sort()).toEqual([...TOOL_NAMES].sort());
    expect(TOOL_NAMES).toHaveLength(10);
    const search = tools.find(t => t.name === 'search')!;
    expect(search.inputSchema).toMatchObject({
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
    });
    for (const t of tools)
      expect(t.annotations, t.name).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
      });
  });

  it('answers a Know tool with citations', async () => {
    const client = await connect();
    const { body } = await call(client, 'get_api', {
      query: 'validateTemplate',
    });
    expect(body.found).toBe(true);
    expect(body.citations.length).toBeGreaterThan(0);
  });

  it('runs every tool end to end', async () => {
    const client = await connect();
    const results = await Promise.all([
      call(client, 'search', { query: 'router loader', limit: 3 }),
      call(client, 'get_component', { name: 'Button' }),
      call(client, 'get_tokens', { category: 'space' }),
      call(client, 'validate_template', { code: 'export const a = 1;' }),
      call(client, 'check_tokens', { css: '.a { color: var(--color-text); }' }),
      call(client, 'validate_pidl', { spec: { kind: 'component' } }),
      call(client, 'explain_error', { message: 'GUARD_DENIED' }),
      call(client, 'scaffold_route', {
        path: 'about',
        options: { loader: true },
      }),
      call(client, 'scaffold_component', { name: 'ProfileTile', kind: 'atom' }),
    ]);
    expect(results.map(r => r.isError)).toEqual(results.map(() => false));
    const [s, comp, tok, tpl, css, pidl, err, route, cmp] = results.map(
      r => r.body
    );
    expect(s.results).toHaveLength(3);
    expect(comp.found).toBe(true);
    expect(tok.tokens.every((t: string) => t.startsWith('--space'))).toBe(true);
    expect(tpl.ok).toBe(true);
    expect(css.ok).toBe(true);
    expect(pidl.valid).toBe(false);
    expect(err.found).toBe(true);
    expect(route.files.map((f: { path: string }) => f.path)).toContain(
      'src/routes/about/loader.ts'
    );
    expect(cmp.files).toHaveLength(3);
  });

  it('returns a tool error for a scaffold it refuses, not a crash', async () => {
    const client = await connect();
    const r = (await client.callTool({
      name: 'scaffold_route',
      arguments: { path: '../x' },
    })) as Text;
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(
      /Route segment "\.\." is not one the router reads/
    );
    // Card has a PIDL spec; Show is a ui-kit export with none.
    for (const name of ['Card', 'Show']) {
      const taken = (await client.callTool({
        name: 'scaffold_component',
        arguments: { name },
      })) as Text;
      expect(taken.isError, name).toBe(true);
      expect(taken.content[0].text).toMatch(
        /already a @pithyjs\/ui-kit export/
      );
    }
  });

  it('rejects a __proto__ key before any schema sees it', async () => {
    const client = await connect();
    const args = JSON.parse('{"query":"signal","__proto__":{"polluted":true}}');
    await expect(
      client.callTool({ name: 'search', arguments: args })
    ).rejects.toThrow(/__proto__/);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('rejects a nested constructor key in a free-form argument', async () => {
    const client = await connect();
    const args = JSON.parse(
      '{"spec":{"props":[{"constructor":{"prototype":{"x":1}}}]}}'
    );
    await expect(
      client.callTool({ name: 'validate_pidl', arguments: args })
    ).rejects.toThrow(/spec\.props\[0\]\.constructor/);
  });

  it('serves entries, components and tokens as resources', async () => {
    const client = await connect();
    const templates = await client.listResourceTemplates();
    expect(templates.resourceTemplates.map(t => t.uriTemplate).sort()).toEqual([
      'pithy://component/{name}',
      'pithy://entry/{id}',
    ]);
    const { resources } = await client.listResources();
    expect(resources.map(r => r.uri)).toContain('pithy://tokens');
    const read = async (uri: string) =>
      JSON.parse(
        ((await client.readResource({ uri })).contents[0] as { text: string })
          .text
      );
    expect((await read('pithy://tokens')).tokens.length).toBeGreaterThan(100);
    expect((await read('pithy://component/Button')).found).toBe(true);
    expect(
      (await read('pithy://entry/pithy.babel.validate-template')).found
    ).toBe(true);
    expect((await read('pithy://entry/nope.nothing')).found).toBe(false);
    expect((await read('pithy://component/%E0%A4%A')).found).toBe(false);
  });
});
