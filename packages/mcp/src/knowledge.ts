/** @codex { "id": "pithy.mcp.knowledge", "title": "MCP Knowledge Model", "category": "feature", "risk": "medium" } */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

/** @codexApi {"parent":"pithy.mcp.knowledge","name":"KnowledgeScope","stability":"experimental","signature":"type KnowledgeScope = 'public' | 'all'"} */
/** `public`: published packages only. `all`: every package in the checkout. */
export type KnowledgeScope = 'public' | 'all';

/** @codexApi {"parent":"pithy.mcp.knowledge","name":"Citation","stability":"experimental","signature":"interface Citation { entryId?: string; file: string; line?: number }"} */
/** Where an answer comes from: a repo-relative file, and the line when known. */
export interface Citation {
  entryId?: string;
  file: string;
  line?: number;
}

/** @codexApi {"parent":"pithy.mcp.knowledge","name":"SourcePlace","stability":"experimental","signature":"interface SourcePlace { pkg: string; file: string; line: number }"} */
/** An annotation's package, repo-relative file and line. */
export interface SourcePlace {
  pkg: string;
  file: string;
  line: number;
}

/** @codexApi {"parent":"pithy.mcp.knowledge","name":"KnowledgeApi","stability":"experimental","signature":"interface KnowledgeApi"} */
/** One `@codexApi`, joined with the declaration it annotates. */
export interface KnowledgeApi {
  name: string;
  stability: string | null;
  signature: string | null;
  kind: string | null;
  summary: string | null;
  params: Array<{ name: string; type: string | null; description: string }>;
  returns: string | null;
  /** The declaration's place; `null` when no source declares it. */
  place: SourcePlace | null;
}

/** @codexApi {"parent":"pithy.mcp.knowledge","name":"KnowledgeExample","stability":"experimental","signature":"interface KnowledgeExample { name: string; file: string; line: number; code: string }"} */
/** A test marked `// @codex:example <entry id>`. */
export interface KnowledgeExample {
  name: string;
  file: string;
  line: number;
  code: string;
}

/** @codexApi {"parent":"pithy.mcp.knowledge","name":"KnowledgeEntry","stability":"experimental","signature":"interface KnowledgeEntry"} */
/** A Codex entry with its APIs, places and examples. */
export interface KnowledgeEntry {
  id: string;
  title: string | null;
  category: string | null;
  tags: string[];
  related: string[];
  places: SourcePlace[];
  apis: KnowledgeApi[];
  examples: KnowledgeExample[];
}

/** @codexApi {"parent":"pithy.mcp.knowledge","name":"KnowledgeComponent","stability":"experimental","signature":"interface KnowledgeComponent { name: string; id: string; file: string; spec: Record<string, unknown> }"} */
/** A PIDL spec and the file it was read from. */
export interface KnowledgeComponent {
  name: string;
  id: string;
  file: string;
  spec: Record<string, unknown>;
}

/** @codexApi {"parent":"pithy.mcp.knowledge","name":"Knowledge","stability":"experimental","signature":"interface Knowledge"} */
/** Everything the tools answer from. Serialised as `dist/snapshot.json`. */
export interface Knowledge {
  format: 1;
  scope: KnowledgeScope;
  entries: KnowledgeEntry[];
  components: KnowledgeComponent[];
  tokens: { file: string; names: string[] };
}

/** @codexApi {"parent":"pithy.mcp.knowledge","name":"CodexDataLike","stability":"experimental","signature":"interface CodexDataLike"} */
/** The shape `readCodex` from `@pithyjs/codex/reader` returns. */
export interface CodexDataLike {
  index: {
    entries: Array<{
      id: string;
      title?: string;
      category?: string;
      tags?: string[];
      related?: string[];
      apis?: Array<{ name: string; stability?: string; signature?: string }>;
    }>;
  };
  sources: {
    entries: Record<string, SourcePlace[]>;
    apis: Record<
      string,
      Array<
        SourcePlace & {
          kind: string | null;
          signature: string | null;
          summary: string | null;
          params: KnowledgeApi['params'];
          returns: string | null;
        }
      >
    >;
    examples: Record<string, KnowledgeExample[]>;
  };
}

const PIDL_DIR = 'packages/pidl-catalog/specs';
const TOKENS_FILE =
  'packages/design-system/src/manifest/_generated/token-names.json';

// The reader lists in readdir order, which differs across file systems.
const byPlace = <T extends { file: string; line: number }>(list: T[] = []) =>
  [...list].sort((a, b) =>
    a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line
  );

const readJson = <T>(path: string): T =>
  JSON.parse(readFileSync(path, 'utf8')) as T;

/**
 * Joins Codex data with PIDL specs and token names into {@link Knowledge}.
 * Each index API takes the source declaration with its signature, else the
 * first one, and serves that declaration's signature; examples are only those
 * Codex read from tests.
 *
 * @param codex - `readCodex` output.
 * @param scope - The scope `codex` was read at.
 * @param components - PIDL specs.
 * @param tokens - Token names and the file they came from.
 * @returns The knowledge the tools read.
 */
/** @codexApi {"parent":"pithy.mcp.knowledge","name":"assembleKnowledge","stability":"experimental","signature":"(codex: CodexDataLike, scope: KnowledgeScope, components: KnowledgeComponent[], tokens: Knowledge['tokens']) => Knowledge"} */
export function assembleKnowledge(
  codex: CodexDataLike,
  scope: KnowledgeScope,
  components: KnowledgeComponent[],
  tokens: Knowledge['tokens']
): Knowledge {
  const entries = codex.index.entries.map((e): KnowledgeEntry => {
    const apis = (e.apis ?? []).map((a): KnowledgeApi => {
      const decls = byPlace(codex.sources.apis[`${e.id} ${a.name}`]);
      const decl =
        decls.find(d => d.signature === (a.signature ?? null)) ?? decls[0];
      return {
        name: a.name,
        stability: a.stability ?? null,
        // The source is current; the index can lag it.
        signature: decl?.signature ?? a.signature ?? null,
        kind: decl?.kind ?? null,
        summary: decl?.summary ?? null,
        params: decl?.params ?? [],
        returns: decl?.returns ?? null,
        place: decl
          ? { pkg: decl.pkg, file: decl.file, line: decl.line }
          : null,
      };
    });
    return {
      id: e.id,
      title: e.title ?? null,
      category: e.category ?? null,
      tags: e.tags ?? [],
      related: e.related ?? [],
      places: byPlace(codex.sources.entries[e.id]),
      apis,
      examples: byPlace(codex.sources.examples[e.id]),
    };
  });
  return { format: 1, scope, entries, components, tokens };
}

function readComponents(root: string): KnowledgeComponent[] {
  const out: KnowledgeComponent[] = [];
  const walk = (dir: string) => {
    if (!existsSync(dir)) return;
    const items = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : 1
    );
    for (const item of items) {
      const path = join(dir, item.name);
      if (item.isDirectory()) walk(path);
      else if (item.name.endsWith('.pidl.json')) {
        const spec = readJson<Record<string, unknown>>(path);
        out.push({
          name: String(spec.name),
          id: String(spec.id),
          file: relative(root, path).split(sep).join('/'),
          spec,
        });
      }
    }
  };
  walk(join(root, PIDL_DIR));
  return out;
}

interface CodexReader {
  readCodex(options: { root: string; scope: KnowledgeScope }): CodexDataLike;
}

/**
 * Builds {@link Knowledge} from a checkout: Codex data through
 * `@pithyjs/codex/reader` (imported here, on demand), PIDL specs and token
 * names read from disk. The build script calls it with `public` for the
 * snapshot; repo mode calls it with `all`.
 *
 * @param root - The repository root, which holds `codex.index.json`.
 * @param scope - Which packages to cover.
 * @returns The knowledge for that scope.
 * @throws When `@pithyjs/codex` is not installed or `codex.index.json` is missing.
 */
/** @codexApi {"parent":"pithy.mcp.knowledge","name":"buildKnowledge","stability":"experimental","signature":"(root: string, scope: KnowledgeScope) => Promise<Knowledge>"} */
export async function buildKnowledge(
  root: string,
  scope: KnowledgeScope
): Promise<Knowledge> {
  let reader: CodexReader;
  try {
    reader = (await import('@pithyjs/codex/reader')) as CodexReader;
  } catch (e) {
    throw new Error(
      `Repo mode needs @pithyjs/codex installed beside @pithyjs/mcp (${(e as Error).message})`
    );
  }
  const abs = resolve(root);
  const tokens = readJson<{ tokens: string[] }>(join(abs, TOKENS_FILE)).tokens;
  return assembleKnowledge(
    reader.readCodex({ root: abs, scope }),
    scope,
    readComponents(abs),
    { file: TOKENS_FILE, names: tokens }
  );
}

/**
 * Reads a serialised {@link Knowledge}; by default the snapshot bundled in
 * this package's `dist/`.
 *
 * @param file - The snapshot file.
 * @returns The knowledge it holds.
 * @throws When the file is not a format-1 snapshot.
 */
/** @codexApi {"parent":"pithy.mcp.knowledge","name":"loadSnapshot","stability":"experimental","signature":"(file?: string | URL) => Knowledge"} */
export function loadSnapshot(
  file: string | URL = new URL('./snapshot.json', import.meta.url)
): Knowledge {
  const k = JSON.parse(readFileSync(file, 'utf8')) as Partial<Knowledge>;
  if (
    k?.format !== 1 ||
    !Array.isArray(k.entries) ||
    !Array.isArray(k.components) ||
    !Array.isArray(k.tokens?.names)
  ) {
    throw new Error(`${String(file)} is not a @pithyjs/mcp snapshot`);
  }
  return k as Knowledge;
}

/**
 * The nearest directory at or above `from` that holds `codex.index.json`.
 *
 * @param from - Where to start.
 * @returns That directory, or `null` when there is none.
 */
/** @codexApi {"parent":"pithy.mcp.knowledge","name":"findRepoRoot","stability":"experimental","signature":"(from: string) => string | null"} */
export function findRepoRoot(from: string): string | null {
  let dir = resolve(from);
  for (;;) {
    if (existsSync(join(dir, 'codex.index.json'))) return dir;
    const up = dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

/**
 * The citations of an entry: its `@codex` places, then its API declarations.
 *
 * @param entry - The entry.
 * @returns One citation per place, or the index when Codex places it nowhere.
 */
/** @codexApi {"parent":"pithy.mcp.knowledge","name":"entryCitations","stability":"experimental","signature":"(entry: KnowledgeEntry) => Citation[]"} */
export function entryCitations(entry: KnowledgeEntry): Citation[] {
  const out: Citation[] = [];
  const seen = new Set<string>();
  const add = (p: SourcePlace) => {
    const key = `${p.file}:${p.line}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ entryId: entry.id, file: p.file, line: p.line });
  };
  entry.places.forEach(add);
  for (const a of entry.apis) if (a.place) add(a.place);
  return out.length > 0
    ? out
    : [{ entryId: entry.id, file: 'codex.index.json' }];
}
