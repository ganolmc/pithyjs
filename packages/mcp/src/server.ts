/** @codex { "id": "pithy.mcp.server", "title": "PithyJS MCP Server", "category": "feature", "risk": "medium" } */

import { readFileSync } from 'node:fs';
import {
  McpServer,
  ResourceTemplate,
} from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { z } from 'zod';

import { explainError } from './errors/catalog.js';
import { guardTransport } from './guard.js';
import type { Knowledge } from './knowledge.js';
import { getApi, getComponent } from './lookup.js';
import { validatePidl } from './pidl.js';
import {
  scaffoldComponent,
  scaffoldRoute,
  takenComponentNames,
} from './scaffold.js';
import { MAX_SEARCH_LIMIT, search } from './search.js';
import { checkTemplate } from './template.js';
import { checkTokens, getTokens } from './tokens.js';
import { describeCall, type UsageEntry } from './usage.js';

/** @codexApi {"parent":"pithy.mcp.server","name":"TOOL_NAMES","stability":"experimental","signature":"readonly string[]"} */
/** Every tool the server registers. */
export const TOOL_NAMES = [
  'search',
  'get_api',
  'get_component',
  'get_tokens',
  'validate_template',
  'check_tokens',
  'validate_pidl',
  'explain_error',
  'scaffold_route',
  'scaffold_component',
] as const;

const VERSION = (
  JSON.parse(
    readFileSync(new URL('../package.json', import.meta.url), 'utf8')
  ) as {
    version: string;
  }
).version;

// No tool writes files or reaches the network; scaffolds return files.
const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

const json = (value: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }],
});

// A malformed escape stays as written, so the lookup reports it not found.
const decode = (v: string | string[]) => {
  const s = String(v);
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

const resource = (uri: URL, value: unknown) => ({
  contents: [
    {
      uri: uri.href,
      mimeType: 'application/json',
      text: JSON.stringify(value, null, 2),
    },
  ],
});

/** @codexApi {"parent":"pithy.mcp.server","name":"PithyServerOptions","stability":"experimental","signature":"interface PithyServerOptions { log?: (entry: UsageEntry) => void; mode?: 'repo' | 'snapshot' }"} */
/** `log` receives one entry per tool call; `mode` is recorded in it. */
export interface PithyServerOptions {
  log?: (entry: UsageEntry) => void;
  mode?: 'repo' | 'snapshot';
}

const INSTRUCTIONS = `PithyJS framework knowledge, from the source. Answers carry citations; "found: false" means the knowledge has no such thing, so do not guess.
- Before using a PithyJS API or ui-kit component you have not read this session: get_api or get_component, not memory.
- After writing or editing an html\`\` template or a .pithy file: validate_template.
- After writing or editing CSS or SCSS: check_tokens (unknown tokens, raw colors, physical properties).
- After writing a .pidl.json spec: validate_pidl.
- On a PithyJS error or warning message: explain_error.
- New route or component: scaffold_route / scaffold_component; they return files and write nothing.`;

/**
 * An MCP server whose tools and resources answer from `knowledge`. Connect it
 * with {@link connectPithyServer}, which guards every tool's input.
 *
 * @param knowledge - The snapshot, or a function returning the current
 *   knowledge on each call (repo mode refreshes it).
 * @param options - The usage log and the mode it records.
 * @returns The server, not yet connected.
 */
/** @codexApi {"parent":"pithy.mcp.server","name":"createPithyServer","stability":"experimental","signature":"(knowledge: Knowledge | (() => Promise<Knowledge>), options?: PithyServerOptions) => McpServer"} */
export function createPithyServer(
  knowledge: Knowledge | (() => Promise<Knowledge>),
  options: PithyServerOptions = {}
): McpServer {
  const current =
    typeof knowledge === 'function'
      ? knowledge
      : () => Promise.resolve(knowledge);
  const run = `${process.pid}-${Date.now().toString(36)}`;
  const server = new McpServer(
    { name: 'pithyjs', version: VERSION },
    { instructions: INSTRUCTIONS }
  );
  const record = (
    entry: Omit<UsageEntry, 'ts' | 'run' | 'v' | 'mode' | 'ms'>,
    started: number
  ) => {
    if (!options.log) return;
    try {
      options.log({
        ts: new Date().toISOString(),
        run,
        v: VERSION,
        mode: options.mode ?? 'snapshot',
        ms: Math.round(performance.now() - started),
        ...entry,
      });
    } catch {
      // The log never fails a call.
    }
  };

  // The SDK's generic signatures exhaust the root tsconfig's checker
  // (TS2589, then out of memory), so registration goes through these.
  const register = server.registerTool.bind(server) as unknown as (
    name: string,
    config: {
      description: string;
      inputSchema: z.ZodRawShape;
      annotations: Record<string, boolean>;
    },
    cb: (args: never) => unknown
  ) => void;
  const tool = <S extends z.ZodRawShape>(
    name: (typeof TOOL_NAMES)[number],
    description: string,
    inputSchema: S,
    answer: (
      args: z.infer<z.ZodObject<S>>,
      k: Knowledge
    ) => ReturnType<typeof json> | Promise<ReturnType<typeof json>>
  ) =>
    register(
      name,
      { description, inputSchema, annotations: READ_ONLY },
      (async (args: z.infer<z.ZodObject<S>>) => {
        const started = performance.now();
        const a = args as Record<string, unknown>;
        try {
          const result = await answer(args, await current());
          record(
            describeCall(name, a, JSON.parse(result.content[0].text)),
            started
          );
          return result;
        } catch (e) {
          record(describeCall(name, a, undefined), started);
          throw e;
        }
      }) as (args: never) => unknown
    );
  const registerResource = server.registerResource.bind(server) as unknown as (
    name: string,
    uri: string | ResourceTemplate,
    meta: { description: string; mimeType: string },
    read: (uri: URL, vars: Record<string, string | string[]>) => unknown
  ) => void;
  const readable = (
    name: string,
    uri: string | ResourceTemplate,
    meta: { description: string; mimeType: string },
    read: (
      uri: URL,
      vars: Record<string, string | string[]>,
      k: Knowledge
    ) => unknown
  ) =>
    registerResource(name, uri, meta, async (u, vars) =>
      read(u, vars, await current())
    );

  tool(
    'search',
    'Search PithyJS entries, APIs and ui-kit components. Hits carry citations.',
    {
      query: z.string().min(1).max(500),
      limit: z.number().int().min(1).max(MAX_SEARCH_LIMIT).optional(),
    },
    ({ query, limit }, k) => json({ results: search(k, query, limit ?? 10) })
  );
  tool(
    'get_api',
    'Look up a Codex entry by id (e.g. "pithy.babel.validate-template") or an API by name (e.g. "validateTemplate"): signature, docs, examples from @codex:example tests, citations.',
    { query: z.string().min(1).max(300) },
    ({ query }, k) => json(getApi(k, query))
  );
  tool(
    'get_component',
    'Get a ui-kit component\'s PIDL spec (props, slots, tokens, a11y, AI guidance) by name, e.g. "Button".',
    { name: z.string().min(1).max(200) },
    ({ name }, k) => json(getComponent(k, name))
  );
  tool(
    'get_tokens',
    'List design-system token names, optionally one family such as "color", "space" or "radius".',
    { category: z.string().max(50).optional() },
    ({ category }, k) => json(getTokens(k, category))
  );
  tool(
    'validate_template',
    "Check html`` templates in a .ts module, or a .pithy file, for component attributes that will not reach the component as meant (the Vite plugin's check).",
    {
      code: z.string().max(1_000_000),
      filename: z.string().max(500).optional(),
    },
    async ({ code, filename }, k) => json(await checkTemplate(code, filename))
  );
  tool(
    'check_tokens',
    'Check CSS/SCSS for unknown design tokens (with did-you-mean), raw colors (hex, rgb(), hsl(), oklch()…) and physical properties (margin/padding/border sides and corner radii, inset sides, width/height, and left/right in text-align, float and clear).',
    { css: z.string().max(1_000_000) },
    ({ css }, k) => json(checkTokens(css, k.tokens.names))
  );
  tool(
    'validate_pidl',
    'Validate a PIDL component spec (object or JSON text).',
    { spec: z.unknown() },
    ({ spec }, k) => json(validatePidl(spec))
  );
  tool(
    'explain_error',
    'Explain a PithyJS error or warning message from a curated catalog that cites where each is emitted.',
    { message: z.string().min(1).max(10_000) },
    ({ message }, k) => json(explainError(k, message))
  );
  tool(
    'scaffold_route',
    'Files for a route under src/routes (page.ts, optional loader.ts and layout.ts). Returns { files: [{ path, contents }] }; writes nothing.',
    {
      path: z.string().max(300),
      options: z
        .object({
          loader: z.boolean().optional(),
          layout: z.boolean().optional(),
        })
        .optional(),
    },
    ({ path, options }, k) => json(scaffoldRoute(path, options))
  );
  tool(
    'scaffold_component',
    'Files for a ui-kit-composed component: .ts returning { el, destroy }, token-only SCSS and a .pidl.json. Returns { files }; writes nothing.',
    {
      name: z.string().max(64),
      kind: z.enum(['atom', 'molecule', 'organism', 'section']).optional(),
    },
    ({ name, kind }, k) =>
      json(scaffoldComponent(name, kind, takenComponentNames(k)))
  );

  readable(
    'entry',
    new ResourceTemplate('pithy://entry/{id}', { list: undefined }),
    {
      description: 'A Codex entry as get_api returns it.',
      mimeType: 'application/json',
    },
    (uri, { id }, k) => resource(uri, getApi(k, decode(id)))
  );
  readable(
    'component',
    new ResourceTemplate('pithy://component/{name}', { list: undefined }),
    {
      description: "A component's PIDL spec as get_component returns it.",
      mimeType: 'application/json',
    },
    (uri, { name }, k) => resource(uri, getComponent(k, decode(name)))
  );
  readable(
    'tokens',
    'pithy://tokens',
    {
      description: 'Every design-system token name.',
      mimeType: 'application/json',
    },
    (uri, _vars, k) => resource(uri, getTokens(k))
  );

  return server;
}

/**
 * Connects `server` to `transport` through {@link guardTransport}, so every
 * tool call's raw arguments pass `guardInput` before any schema parses them.
 *
 * @param server - From {@link createPithyServer}.
 * @param transport - Stdio, or an in-memory transport in tests.
 */
/** @codexApi {"parent":"pithy.mcp.server","name":"connectPithyServer","stability":"experimental","signature":"(server: McpServer, transport: Transport) => Promise<void>"} */
export function connectPithyServer(
  server: McpServer,
  transport: Transport
): Promise<void> {
  return server.connect(guardTransport(transport));
}
