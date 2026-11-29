/** @codex { "id": "pithy.mcp.usage", "title": "MCP Usage Log", "category": "feature", "risk": "low" } */

import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

/** @codexApi {"parent":"pithy.mcp.usage","name":"UsageEntry","stability":"experimental","signature":"interface UsageEntry"} */
/**
 * One tool call. Lookup text (`q`) is kept so misses can be studied; code,
 * CSS and specs are not, only their `size`.
 */
export interface UsageEntry {
  ts: string;
  /** One server process; a client session, in practice. */
  run: string;
  /** Server version. */
  v: string;
  mode: 'repo' | 'snapshot';
  tool: string;
  ms: number;
  /** `found`/`not-found` for lookups, `ok`/`issues` for checks, `invalid` for unparseable input, `error` for a refusal. */
  outcome: 'found' | 'not-found' | 'ok' | 'issues' | 'invalid' | 'error';
  /** Results, issues or files, where the tool returns a count. */
  n?: number;
  /** The lookup text, at most 200 characters. */
  q?: string;
  /** Characters of code, CSS or spec checked. */
  size?: number;
}

const QUERY_ARGS = ['query', 'name', 'path', 'category', 'message'] as const;
const BODY_ARGS = ['code', 'css', 'spec'] as const;

const lengthOf = (v: unknown) =>
  typeof v === 'string' ? v.length : JSON.stringify(v ?? null).length;

/**
 * The entry for one call, from its arguments and its result body.
 *
 * @param tool - The tool name.
 * @param args - The call's arguments.
 * @param body - The parsed result, or `undefined` when the tool threw.
 * @returns The entry, without `ts`, `run`, `v`, `mode` and `ms`.
 */
/** @codexApi {"parent":"pithy.mcp.usage","name":"describeCall","stability":"experimental","signature":"(tool: string, args: Record<string, unknown>, body: unknown) => Pick<UsageEntry, 'tool' | 'outcome' | 'n' | 'q' | 'size'>"} */
export function describeCall(
  tool: string,
  args: Record<string, unknown>,
  body: unknown
): Pick<UsageEntry, 'tool' | 'outcome' | 'n' | 'q' | 'size'> {
  const key = QUERY_ARGS.find(a => typeof args[a] === 'string');
  const q = key ? (args[key] as string).slice(0, 200) : undefined;
  const bodyKey = BODY_ARGS.find(a => args[a] !== undefined);
  const size = bodyKey ? lengthOf(args[bodyKey]) : undefined;
  const base = { tool, q, size };
  if (body === undefined) return { ...base, outcome: 'error' };
  const b = body as Record<string, unknown>;
  if (typeof b.found === 'boolean')
    return { ...base, outcome: b.found ? 'found' : 'not-found' };
  if (Array.isArray(b.results))
    return {
      ...base,
      outcome: b.results.length > 0 ? 'found' : 'not-found',
      n: b.results.length,
    };
  if (typeof b.error === 'string') return { ...base, outcome: 'invalid' };
  const count = (v: unknown) => (Array.isArray(v) ? v.length : undefined);
  if (typeof b.valid === 'boolean')
    return {
      ...base,
      outcome: b.valid ? 'ok' : 'issues',
      n: count(b.errors),
    };
  if (typeof b.ok === 'boolean')
    return {
      ...base,
      outcome: b.ok ? 'ok' : 'issues',
      n: typeof b.total === 'number' ? b.total : count(b.findings),
    };
  return { ...base, outcome: 'ok', n: count(b.files) };
}

/**
 * A logger that appends each entry to `file` as one JSON line, creating its
 * folder. A write that fails is reported to stderr once, then skipped, so the
 * log can never fail a tool call.
 *
 * @param file - The `.jsonl` file.
 * @returns The logger.
 */
/** @codexApi {"parent":"pithy.mcp.usage","name":"jsonlLogger","stability":"experimental","signature":"(file: string) => (entry: UsageEntry) => void"} */
export function jsonlLogger(file: string): (entry: UsageEntry) => void {
  let warned = false;
  let ready = false;
  return entry => {
    try {
      if (!ready) {
        mkdirSync(dirname(file), { recursive: true });
        ready = true;
      }
      appendFileSync(file, `${JSON.stringify(entry)}\n`);
    } catch (e) {
      if (!warned)
        console.error(
          `pithy-mcp: cannot write the usage log ${file}: ${(e as Error).message}`
        );
      warned = true;
    }
  };
}
