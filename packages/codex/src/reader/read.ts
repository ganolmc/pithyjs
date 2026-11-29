/** @codex { "id": "pithy.codex.reader", "title": "Codex Reader", "category": "feature", "risk": "medium" } */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';

import {
  parseCodexAnnotations,
  parseCodexApiAnnotations,
} from '../annotations.js';
import { parseJSDocComment } from '../extraction/jsdoc-parser.js';
import { stripTestBoilerplate } from '../extraction/readme-sync.js';
import { extractTestExamples } from '../extraction/test-example-extractor.js';
import { DEFAULT_EXTRACTION_CONFIG } from '../extraction/types.js';
import type {
  CodexData,
  CodexScope,
  CodexSources,
  RawIndex,
  SourceExample,
} from './types.js';

const SKIP_DIRS = new Set(['node_modules', 'dist', 'out', 'coverage']);
const SOURCE_EXT = /\.(ts|js|mjs)$/;
const BLOCK = /\/\*\*([\s\S]*?)\*\//g;
const DECL =
  /^\s*export\s+(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(function|class|const|let|interface|type|enum)\b/;

function walk(dir: string, visit: (path: string) => void): void {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) walk(path, visit);
    else visit(path);
  }
}

const readJson = <T>(path: string): T =>
  JSON.parse(readFileSync(path, 'utf8')) as T;

function packageName(root: string, dir: string): string {
  const pkg = resolve(root, dir, 'package.json');
  if (!existsSync(pkg)) return dir;
  return readJson<{ name?: string }>(pkg).name ?? dir;
}

// Codex's scan globs: `packages/*/src`, `apps/*/src` and `src`.
function sourceRoots(root: string): Array<{ src: string; pkg: string }> {
  const roots = [{ src: resolve(root, 'src'), pkg: packageName(root, '.') }];
  for (const top of ['packages', 'apps']) {
    const dir = resolve(root, top);
    if (!existsSync(dir)) continue;
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      if (d.isDirectory()) {
        roots.push({
          src: resolve(dir, d.name, 'src'),
          pkg: packageName(root, `${top}/${d.name}`),
        });
      }
    }
  }
  return roots;
}

const lineAt = (text: string, index: number) =>
  text.slice(0, index).split('\n').length;

const firstParagraph = (text: string) =>
  text
    .split(/\n\s*\n/)[0]
    .replace(/\s+/g, ' ')
    .trim() || null;

function readFile(
  path: string,
  file: string,
  pkg: string,
  out: CodexSources
): void {
  const text = readFileSync(path, 'utf8');
  if (!text.includes('@codex')) return;
  let prev: { end: number; inner: string } | null = null;
  for (const m of text.matchAll(BLOCK)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    const raw = m[0];
    for (const a of parseCodexAnnotations(raw)) {
      (out.entries[a.id] ??= []).push({ pkg, file, line: lineAt(text, start) });
    }
    const apis = parseCodexApiAnnotations(raw);
    if (apis.length > 0) {
      // Skip comments between the annotation and the declaration; a doc
      // comment there (annotation written first) is the API's doc.
      let at = end;
      let below: string | null = null;
      for (;;) {
        const rest = text.slice(at);
        const lead = rest.length - rest.trimStart().length;
        const block = /^\/\*\*([\s\S]*?)\*\//.exec(rest.slice(lead));
        const line = /^\/\/[^\n]*/.exec(rest.slice(lead));
        if (block) {
          if (below === null && !block[1].includes('@codex')) below = block[1];
          at += lead + block[0].length;
        } else if (line) {
          at += lead + line[0].length;
        } else {
          at += lead;
          break;
        }
      }
      const declLine = lineAt(text, at);
      const decl = text.slice(at).split('\n')[0];
      const kind = DECL.exec(decl)?.[1].replace('let', 'const') ?? null;
      // The doc comment is this block's own text, or the one beside it.
      let doc = parseJSDocComment(m[1], { file, line: declLine });
      if (!doc.description.trim() && below !== null) {
        doc = parseJSDocComment(below, { file, line: declLine });
      } else if (
        !doc.description.trim() &&
        prev &&
        !/\S/.test(text.slice(prev.end, start)) &&
        !prev.inner.includes('@codex')
      ) {
        doc = parseJSDocComment(prev.inner, { file, line: declLine });
      }
      for (const api of apis) {
        const key = `${api.parent} ${api.name}`;
        (out.apis[key] ??= []).push({
          pkg,
          file,
          line: declLine,
          kind,
          signature: api.signature ?? null,
          summary: firstParagraph(doc.description),
          params: doc.params.map(p => ({
            name: p.name,
            type: p.type ?? null,
            description: p.description,
          })),
          returns: doc.returns?.description || null,
        });
      }
    }
    prev = { end, inner: m[1] };
  }
}

/** The glob forms Codex's test patterns use: `**`, `*` and literals. */
function globToRegExp(glob: string): RegExp {
  const body = glob
    .split('/')
    .map((part, i, parts) =>
      part === '**'
        ? '(?:[^/]+/)*'
        : part.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*') +
          (i < parts.length - 1 ? '/' : '')
    )
    .join('');
  return new RegExp(`^${body}$`);
}

/**
 * Every example Codex extracts from the tests under `root`, by entry id.
 *
 * @param root - The repository root.
 * @returns The examples, rendered as the README sync renders them.
 */
/** @codexApi {"parent":"pithy.codex.reader","name":"readCodexExamples","stability":"experimental","signature":"(root: string) => Record<string, SourceExample[]>"} */
export function readCodexExamples(
  root: string
): Record<string, SourceExample[]> {
  const key = resolve(root);
  const patterns = DEFAULT_EXTRACTION_CONFIG.testPatterns.map(globToRegExp);
  const out: Record<string, SourceExample[]> = {};
  for (const top of ['packages', 'apps', 'e2e']) {
    walk(resolve(key, top), path => {
      const file = relative(key, path).split(sep).join('/');
      if (!patterns.some(p => p.test(file))) return;
      for (const ex of extractTestExamples(readFileSync(path, 'utf8'), file)) {
        (out[ex.entryId] ??= []).push({
          name: ex.name,
          file,
          line: ex.location.line,
          code: stripTestBoilerplate(ex.code),
        });
      }
    });
  }
  return out;
}

/**
 * Where every entry and API sits under `root`, with its doc comment and
 * examples, read with Codex's own parsers. Every package, private included.
 *
 * @param root - The repository root.
 * @returns The source data for every package.
 */
/** @codexApi {"parent":"pithy.codex.reader","name":"readCodexSources","stability":"experimental","signature":"(root: string) => CodexSources"} */
export function readCodexSources(root: string): CodexSources {
  const key = resolve(root);
  const out: CodexSources = { entries: {}, apis: {}, examples: {} };
  for (const { src, pkg } of sourceRoots(key)) {
    walk(src, path => {
      if (SOURCE_EXT.test(path) && !path.endsWith('.d.ts')) {
        readFile(path, relative(key, path).split(sep).join('/'), pkg, out);
      }
    });
  }
  out.examples = readCodexExamples(key);
  return out;
}

/**
 * `packages/<dir>` of every package not marked `private` in its manifest.
 *
 * @param root - The repository root.
 * @returns The published package directories.
 */
/** @codexApi {"parent":"pithy.codex.reader","name":"publishedPackageDirs","stability":"experimental","signature":"(root: string) => Set<string>"} */
export function publishedPackageDirs(root: string): Set<string> {
  const dirs = new Set<string>();
  const packages = resolve(root, 'packages');
  if (!existsSync(packages)) return dirs;
  for (const d of readdirSync(packages, { withFileTypes: true })) {
    const pkg = resolve(packages, d.name, 'package.json');
    if (!d.isDirectory() || !existsSync(pkg)) continue;
    if (!readJson<{ private?: boolean }>(pkg).private) {
      dirs.add(`packages/${d.name}`);
    }
  }
  return dirs;
}

/**
 * Cuts the index and sources to the packages in `dirs`, or keeps all of them
 * when `dirs` is `null`.
 *
 * Cut to `dirs`, an entry stays when one of its `@codex` or `@codexApi`
 * declarations sits in one of them, keeping only the places, APIs, examples
 * and links found there; an API overload is matched to its declaration by
 * signature. An API no source declares stays with its entry. An
 * entry Codex can no longer place in source is dropped: its package is unknown.
 *
 * @param raw - `codex.index.json`.
 * @param all - {@link readCodexSources} over every package.
 * @param dirs - The `packages/<dir>` to keep, or `null` for every package.
 * @returns The index and sources for those packages.
 */
/** @codexApi {"parent":"pithy.codex.reader","name":"scopeCodex","stability":"experimental","signature":"(raw: RawIndex, all: CodexSources, dirs: Set<string> | null) => CodexData"} */
export function scopeCodex(
  raw: RawIndex,
  all: CodexSources,
  dirs: Set<string> | null
): CodexData {
  const inScope = (place: { file: string }) =>
    dirs === null || dirs.has(place.file.split('/').slice(0, 2).join('/'));
  // Each overload by its own declaration; one no source declares is kept
  // only when every declaration of the name is in scope.
  const apiInScope = (
    id: string,
    api: { name: string; signature?: string }
  ) => {
    const list = all.apis[`${id} ${api.name}`];
    if (list === undefined) return true;
    const own = list.filter(r => r.signature === (api.signature ?? null));
    return own.length > 0 ? own.some(inScope) : list.every(inScope);
  };

  const kept =
    dirs === null
      ? raw.entries
      : raw.entries.filter(
          e =>
            (all.entries[e.id] ?? []).some(inScope) ||
            (e.apis ?? []).some(a =>
              all.apis[`${e.id} ${a.name}`]?.some(inScope)
            )
        );
  const ids = new Set(kept.map(e => e.id));

  const sources: CodexSources = { entries: {}, apis: {}, examples: {} };
  for (const [id, places] of Object.entries(all.entries)) {
    const mine = places.filter(inScope);
    if (ids.has(id) && mine.length > 0) sources.entries[id] = mine;
  }
  for (const [key, list] of Object.entries(all.apis)) {
    const mine = list.filter(inScope);
    if (ids.has(key.slice(0, key.indexOf(' '))) && mine.length > 0) {
      sources.apis[key] = mine;
    }
  }
  for (const [id, list] of Object.entries(all.examples)) {
    const mine = list.filter(inScope);
    if (ids.has(id) && mine.length > 0) sources.examples[id] = mine;
  }

  return {
    index: {
      updatedAt: raw.updatedAt,
      entries: kept.map(e => ({
        id: e.id,
        title: e.title,
        category: e.category,
        tags: e.tags,
        updated: e.updated,
        related: (e.related ?? []).filter(id => ids.has(id)),
        apis: dirs === null ? e.apis : e.apis?.filter(a => apiInScope(e.id, a)),
      })),
    },
    sources,
  };
}

/**
 * The Codex index and source data under `root`, cut to `scope`: `public`
 * (the default) for the published packages only, `all` to include private
 * ones. Any other scope throws. Read afresh on each call.
 *
 * @param options - `root`, the repository root, and the `scope` to read.
 * @returns The index and sources for that scope.
 */
/** @codexApi {"parent":"pithy.codex.reader","name":"readCodex","stability":"experimental","signature":"(options: { root: string; scope?: CodexScope }) => CodexData"} */
export function readCodex(options: {
  root: string;
  scope?: CodexScope;
}): CodexData {
  const { root, scope = 'public' } = options;
  // Fail closed: a typo or 'private' must not read everything.
  if (scope !== 'public' && scope !== 'all') {
    throw new Error(
      `readCodex: scope must be 'public' or 'all', got ${JSON.stringify(scope)}`
    );
  }
  const raw = readJson<RawIndex>(resolve(root, 'codex.index.json'));
  return scopeCodex(
    raw,
    readCodexSources(root),
    scope === 'public' ? publishedPackageDirs(root) : null
  );
}
