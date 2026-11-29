import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Knowledge } from './knowledge.js';
import { refreshing } from './refresh.js';
import { connectPithyServer, createPithyServer } from './server.js';
import { repoKnowledge } from './test-support/repo.js';
import { jsonlLogger, type UsageEntry } from './usage.js';

const clients: Client[] = [];
afterEach(async () => {
  await Promise.all(clients.splice(0).map(c => c.close()));
});

async function connect(
  knowledge: Knowledge | (() => Promise<Knowledge>),
  log?: (e: UsageEntry) => void
) {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await connectPithyServer(
    createPithyServer(knowledge, { log, mode: 'repo' }),
    serverSide
  );
  const client = new Client({ name: 'test', version: '0.0.0' });
  await client.connect(clientSide);
  clients.push(client);
  return client;
}

describe('usage log', () => {
  // @codex:example pithy.mcp.usage
  it('records one entry per tool call, with the outcome and no code', async () => {
    const entries: UsageEntry[] = [];
    const client = await connect(await repoKnowledge('public'), e =>
      entries.push(e)
    );
    const css = '.a{color:var(--color-primry)}';
    await client.callTool({ name: 'get_api', arguments: { query: 'signal' } });
    await client.callTool({
      name: 'get_api',
      arguments: { query: 'noSuchThingAtAll' },
    });
    await client.callTool({ name: 'check_tokens', arguments: { css } });
    await client.callTool({
      name: 'scaffold_component',
      arguments: { name: 'Card' },
    });
    expect(
      entries.map(({ tool, outcome, q, n, size }) => ({
        tool,
        outcome,
        q,
        n,
        size,
      }))
    ).toEqual([
      {
        tool: 'get_api',
        outcome: 'found',
        q: 'signal',
        n: undefined,
        size: undefined,
      },
      {
        tool: 'get_api',
        outcome: 'not-found',
        q: 'noSuchThingAtAll',
        n: undefined,
        size: undefined,
      },
      {
        tool: 'check_tokens',
        outcome: 'issues',
        q: undefined,
        n: 1,
        size: css.length,
      },
      {
        tool: 'scaffold_component',
        outcome: 'error',
        q: 'Card',
        n: undefined,
        size: undefined,
      },
    ]);
    for (const e of entries) {
      expect(e).toMatchObject({ mode: 'repo', v: expect.any(String) });
      expect(e.ms).toBeGreaterThanOrEqual(0);
      expect(JSON.stringify(e)).not.toContain('--color-primry');
    }
    expect(new Set(entries.map(e => e.run)).size).toBe(1);
  });

  it('never lets a failing log break a tool call', async () => {
    const client = await connect(await repoKnowledge('public'), () => {
      throw new Error('disk full');
    });
    const r = (await client.callTool({
      name: 'get_api',
      arguments: { query: 'signal' },
    })) as { isError?: boolean };
    expect(r.isError ?? false).toBe(false);
  });

  it('appends JSON lines to a file, creating its folder', () => {
    const file = join(
      mkdtempSync(join(tmpdir(), 'pithy-mcp-')),
      'a',
      'b.jsonl'
    );
    const log = jsonlLogger(file);
    const e = { ts: 't', tool: 'search' } as UsageEntry;
    log(e);
    log(e);
    expect(
      readFileSync(file, 'utf8')
        .trim()
        .split('\n')
        .map(l => JSON.parse(l))
    ).toEqual([e, e]);
  });
});

describe('refreshing knowledge', () => {
  const k = (n: number) => ({ entries: { length: n } }) as unknown as Knowledge;

  it('rebuilds once the knowledge is older than maxAge, sharing one build', async () => {
    let now = 0;
    const build = vi.fn(async () => k(2));
    const get = refreshing(k(1), build, 5000, () => now);
    expect((await get()).entries.length).toBe(1);
    now = 6000;
    const [a, b] = await Promise.all([get(), get()]);
    expect([a.entries.length, b.entries.length]).toEqual([2, 2]);
    expect(build).toHaveBeenCalledTimes(1);
    now = 7000;
    await get();
    expect(build).toHaveBeenCalledTimes(1);
  });

  it('keeps the last knowledge when a rebuild fails', async () => {
    let now = 0;
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const get = refreshing(
      k(1),
      async () => {
        throw new Error('half-written file');
      },
      5000,
      () => now
    );
    now = 6000;
    expect((await get()).entries.length).toBe(1);
    expect(err).toHaveBeenCalledWith(
      expect.stringMatching(/half-written file/)
    );
    err.mockRestore();
  });

  it('serves an annotation edit to the next call through the server', async () => {
    const base = await repoKnowledge('public');
    let current = base;
    const client = await connect(async () => current);
    const ask = async () =>
      JSON.parse(
        (
          (await client.callTool({
            name: 'get_api',
            arguments: { query: 'brandNewApi' },
          })) as { content: Array<{ text: string }> }
        ).content[0].text
      ).found;
    expect(await ask()).toBe(false);
    const donor = base.entries.find(e => e.apis.length > 0)!;
    current = {
      ...base,
      entries: [
        ...base.entries,
        {
          ...donor,
          id: 'pithy.test.brand-new',
          apis: [{ ...donor.apis[0], name: 'brandNewApi' }],
        },
      ],
    };
    expect(await ask()).toBe(true);
  });
});
