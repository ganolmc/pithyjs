/** @codex { "id": "pithy.mcp.search", "title": "MCP Search", "category": "feature", "risk": "low" } */

import { entryCitations, type Citation, type Knowledge } from './knowledge.js';

/** @codexApi {"parent":"pithy.mcp.search","name":"SearchHit","stability":"experimental","signature":"interface SearchHit"} */
/** One ranked result. `id` is an entry id, `"<entry id> <api>"`, or a component name. */
export interface SearchHit {
  kind: 'entry' | 'api' | 'component';
  id: string;
  title: string;
  entryId?: string;
  summary: string | null;
  score: number;
  citations: Citation[];
}

/** @codexApi {"parent":"pithy.mcp.search","name":"MAX_SEARCH_LIMIT","stability":"experimental","signature":"50"} */
/** The most hits one search returns. */
export const MAX_SEARCH_LIMIT = 50;

/**
 * Lowercased words of `text`, split on camelCase, punctuation and spaces.
 *
 * @param text - Any text.
 * @returns Its words, in order.
 */
/** @codexApi {"parent":"pithy.mcp.search","name":"tokenize","stability":"experimental","signature":"(text: string) => string[]"} */
export function tokenize(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

interface Doc {
  hit: Omit<SearchHit, 'score'>;
  /** Exact names, compared whole against the query. */
  names: string[];
  /** [words, weight] per field. */
  fields: Array<[Set<string>, number]>;
}

const words = (...texts: Array<string | null | undefined>) =>
  new Set(texts.flatMap(t => (t ? tokenize(t) : [])));

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

function buildDocs(k: Knowledge): Doc[] {
  const docs: Doc[] = [];
  for (const e of k.entries) {
    const citations = entryCitations(e);
    docs.push({
      hit: {
        kind: 'entry',
        id: e.id,
        title: e.title ?? e.id,
        summary: null,
        citations,
      },
      names: [e.id, e.title ?? ''],
      fields: [
        [words(e.id), 3],
        [words(e.title), 3],
        [words(...e.tags), 2],
        [words(...e.apis.map(a => a.name)), 1],
      ],
    });
    for (const a of e.apis) {
      docs.push({
        hit: {
          kind: 'api',
          id: `${e.id} ${a.name}`,
          title: a.name,
          entryId: e.id,
          summary: a.summary,
          citations: a.place
            ? [{ entryId: e.id, file: a.place.file, line: a.place.line }]
            : citations,
        },
        names: [a.name],
        fields: [
          [words(a.name), 4],
          [words(e.title, ...e.tags), 1],
          [words(a.summary), 1],
        ],
      });
    }
  }
  for (const c of k.components) {
    const ai = (c.spec.ai ?? {}) as Record<string, unknown>;
    const synonyms = strings(ai.synonyms);
    const description =
      typeof c.spec.description === 'string' ? c.spec.description : null;
    docs.push({
      hit: {
        kind: 'component',
        id: c.name,
        title: String(c.spec.displayName ?? c.name),
        summary: description,
        citations: [{ file: c.file }],
      },
      names: [c.name, c.id, ...synonyms],
      fields: [
        [words(c.name, c.id), 4],
        [words(...synonyms), 2],
        [words(description), 1],
      ],
    });
  }
  return docs;
}

const cache = new WeakMap<Knowledge, Doc[]>();

/**
 * Ranks entries, APIs and components against `query`. Each query word scores
 * the best-weighted field holding it (half for a prefix match), and a whole
 * name equal to the query scores 10 more. Ties sort by id, so results are
 * deterministic.
 *
 * @param k - The knowledge to search.
 * @param query - Free text.
 * @param limit - At most this many hits, capped at {@link MAX_SEARCH_LIMIT}.
 * @returns Hits with a score above zero, best first.
 */
/** @codexApi {"parent":"pithy.mcp.search","name":"search","stability":"experimental","signature":"(k: Knowledge, query: string, limit?: number) => SearchHit[]"} */
export function search(k: Knowledge, query: string, limit = 10): SearchHit[] {
  const q = tokenize(query);
  const max = Math.max(0, Math.min(Math.floor(limit), MAX_SEARCH_LIMIT));
  if (q.length === 0 || max === 0) return [];
  let docs = cache.get(k);
  if (!docs) cache.set(k, (docs = buildDocs(k)));
  const whole = query.trim().toLowerCase();
  const hits: SearchHit[] = [];
  for (const d of docs) {
    let score = 0;
    for (const w of q) {
      let best = 0;
      for (const [set, weight] of d.fields) {
        if (set.has(w)) best = Math.max(best, weight);
        else if (w.length >= 3 && [...set].some(s => s.startsWith(w)))
          best = Math.max(best, weight / 2);
      }
      score += best;
    }
    if (score === 0) continue;
    if (d.names.some(n => n.toLowerCase() === whole)) score += 10;
    hits.push({ ...d.hit, score });
  }
  hits.sort(
    (a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
  return hits.slice(0, max);
}
