/** @codex { "id": "pithy.mcp.lookup", "title": "MCP Grounded Lookup", "category": "feature", "risk": "medium" } */

import {
  entryCitations,
  type Citation,
  type Knowledge,
  type KnowledgeComponent,
  type KnowledgeEntry,
} from './knowledge.js';
import { search, type SearchHit } from './search.js';

/** @codexApi {"parent":"pithy.mcp.lookup","name":"NotFound","stability":"experimental","signature":"interface NotFound { found: false; query: string; message: string; suggestions: SearchHit[] }"} */
/** What a lookup returns instead of a guess. */
export interface NotFound {
  found: false;
  query: string;
  message: string;
  suggestions: SearchHit[];
}

/** @codexApi {"parent":"pithy.mcp.lookup","name":"ApiResult","stability":"experimental","signature":"type ApiResult = { found: true; query: string; entries: KnowledgeEntry[]; citations: Citation[] } | NotFound"} */
/** The entries an id or API name resolves to, with their citations. */
export type ApiResult =
  | {
      found: true;
      query: string;
      entries: KnowledgeEntry[];
      citations: Citation[];
    }
  | NotFound;

/** @codexApi {"parent":"pithy.mcp.lookup","name":"ComponentResult","stability":"experimental","signature":"type ComponentResult = { found: true; component: KnowledgeComponent; citations: Citation[] } | NotFound"} */
/** A PIDL spec and its citation. */
export type ComponentResult =
  | { found: true; component: KnowledgeComponent; citations: Citation[] }
  | NotFound;

const notFound = (
  k: Knowledge,
  query: string,
  what: string,
  kind?: SearchHit['kind']
): NotFound => ({
  found: false,
  query,
  message: `No ${what} matches "${query}" in the ${k.scope === 'public' ? 'published packages' : 'checkout'}.`,
  suggestions: search(k, query, 20)
    .filter(h => !kind || h.kind === kind)
    .slice(0, 5),
});

/**
 * Resolves an entry id, or else an API name, to Codex entries. An API name
 * returns each entry that declares it, cut to that API. Examples are the
 * entry's `@codex:example` tests, unchanged.
 *
 * @param k - The knowledge to read.
 * @param query - An entry id such as `pithy.mcp.server`, or an API name.
 * @returns The entries and their citations, or {@link NotFound}.
 */
/** @codexApi {"parent":"pithy.mcp.lookup","name":"getApi","stability":"experimental","signature":"(k: Knowledge, query: string) => ApiResult"} */
export function getApi(k: Knowledge, query: string): ApiResult {
  const q = query.trim();
  const byId = k.entries.find(e => e.id === q);
  let entries: KnowledgeEntry[] = byId ? [byId] : [];
  if (!byId) {
    for (const exact of [true, false]) {
      const same = (n: string) =>
        exact ? n === q : n.toLowerCase() === q.toLowerCase();
      entries = k.entries
        .filter(e => e.apis.some(a => same(a.name)))
        .map(e => ({ ...e, apis: e.apis.filter(a => same(a.name)) }));
      if (entries.length > 0) break;
    }
  }
  if (entries.length === 0) return notFound(k, q, 'entry or API');
  return {
    found: true,
    query: q,
    entries,
    citations: entries.flatMap(entryCitations),
  };
}

// `CTASection` → `cta-section`.
const kebab = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();

/**
 * Finds a component's PIDL spec by name (`Button`), kebab name (`page-section`),
 * id (`ui.button`) or display name, ignoring case.
 *
 * @param k - The knowledge to read.
 * @param name - The component to find.
 * @returns The spec and its file, or {@link NotFound}.
 */
/** @codexApi {"parent":"pithy.mcp.lookup","name":"getComponent","stability":"experimental","signature":"(k: Knowledge, name: string) => ComponentResult"} */
export function getComponent(k: Knowledge, name: string): ComponentResult {
  const q = name.trim().toLowerCase();
  const component = k.components.find(
    c =>
      c.name.toLowerCase() === q ||
      c.id.toLowerCase() === q ||
      c.id.toLowerCase() === `ui.${q}` ||
      kebab(c.name) === q ||
      String(c.spec.displayName ?? '').toLowerCase() === q
  );
  if (!component) return notFound(k, name.trim(), 'component', 'component');
  return { found: true, component, citations: [{ file: component.file }] };
}
