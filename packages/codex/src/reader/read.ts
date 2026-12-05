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
import { extractTestLimitations } from '../extraction/test-limitation-extractor.js';
import { DEFAULT_EXTRACTION_CONFIG } from '../extraction/types.js';
import ts from 'typescript';
import type {
  CodexData,
  CodexScope,
  CodexSources,
  FoundLimitation,
  LimitationIssue,
  RawIndex,
  SourceExample,
  SourceLimitation,
} from './types.js';

const SKIP_DIRS = new Set(['node_modules', 'dist', 'out', 'coverage']);
const SOURCE_EXT = /\.(ts|js|mjs)$/;
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
const DECLARATION = /^\/\*\*[\s*]*@codex(?![\w:])/;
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
  out: CodexSources,
  found: FoundLimitation[]
): void {
  const text = readFileSync(path, 'utf8');
  if (!text.includes('@codex')) return;
  let prev: { end: number; inner: string } | null = null;
  for (const { pos: start, end } of docComments(path, text)) {
    const raw = text.slice(start, end);
    const m = [raw, raw.slice(3, -2)];
    const entries = parseCodexAnnotations(raw);
    // Only those with limitations: other broken ones are the reference-data
    // audit's.
    if (
      entries.length === 0 &&
      DECLARATION.test(raw) &&
      /\blimitations\b/.test(raw)
    ) {
      const id = /"id"\s*:\s*"([^"]*)"/.exec(raw)?.[1] ?? '?';
      found.push({
        kind: 'entry',
        entryId: '',
        file,
        line: lineAt(text, start),
        test: null,
        fields: null,
        error: `the @codex annotation of "${id}" does not parse, so its limitations are lost`,
      });
    }
    for (const a of entries) {
      const line = lineAt(text, start);
      (out.entries[a.id] ??= []).push({ pkg, file, line });
      if (a.limitations === undefined) continue;
      const at = {
        kind: 'entry',
        entryId: a.id,
        file,
        line,
        test: null,
      } as const;
      if (Array.isArray(a.limitations)) {
        for (const fields of a.limitations)
          found.push({ ...at, fields, error: null });
      } else {
        found.push({
          ...at,
          fields: a.limitations,
          error: '"limitations" must be an array',
        });
      }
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

/** Whether a comment, not code or a string, starts at `pos`. */
function commentStarts(sf: ts.SourceFile, pos: number): boolean {
  let node: ts.Node = sf;
  descend: for (;;) {
    for (const child of node.getChildren(sf)) {
      if (pos >= child.end) continue;
      if (pos < child.pos) return false;
      if (ts.isJSDoc(child)) return child.pos === pos;
      if (pos >= child.getStart(sf)) {
        node = child;
        continue descend;
      }
      return [
        ...(ts.getLeadingCommentRanges(sf.text, child.pos) ?? []),
        ...(ts.getTrailingCommentRanges(sf.text, child.pos) ?? []),
      ].some(r => r.pos === pos);
    }
    return false;
  }
}

/** Every doc comment in `text`, in order; not lookalikes in strings. */
function docComments(path: string, text: string): ts.TextRange[] {
  let sf: ts.SourceFile | undefined;
  const out: ts.TextRange[] = [];
  const block = /\/\*\*[\s\S]*?\*\//g;
  for (let m; (m = block.exec(text)); ) {
    sf ??= ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
    if (commentStarts(sf, m.index)) {
      out.push({ pos: m.index, end: m.index + m[0].length });
    } else {
      block.lastIndex = m.index + 3;
    }
  }
  return out;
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
  return readTests(root).examples;
}

function readTests(root: string): {
  examples: Record<string, SourceExample[]>;
  found: FoundLimitation[];
} {
  const key = resolve(root);
  const patterns = DEFAULT_EXTRACTION_CONFIG.testPatterns.map(globToRegExp);
  const examples: Record<string, SourceExample[]> = {};
  const found: FoundLimitation[] = [];
  for (const top of ['packages', 'apps', 'e2e', 'tests']) {
    walk(resolve(key, top), path => {
      const file = relative(key, path).split(sep).join('/');
      const example = patterns.some(p => p.test(file));
      if (!example && !TEST_FILE.test(file)) return;
      const text = readFileSync(path, 'utf8');
      for (const lim of extractTestLimitations(text, file)) {
        found.push({ kind: 'test', ...lim });
      }
      if (!example) return;
      for (const ex of extractTestExamples(text, file)) {
        (examples[ex.entryId] ??= []).push({
          name: ex.name,
          file,
          line: ex.location.line,
          code: stripTestBoilerplate(ex.code),
        });
      }
    });
  }
  return { examples, found };
}

/**
 * Where every entry and API sits under `root`, with its doc comment,
 * examples and the known limitations {@link checkLimitations} passes, read
 * with Codex's own parsers. Every package, private included.
 *
 * @param root - The repository root.
 * @returns The source data for every package.
 */
/** @codexApi {"parent":"pithy.codex.reader","name":"readCodexSources","stability":"experimental","signature":"(root: string) => CodexSources"} */
export function readCodexSources(root: string): CodexSources {
  const { sources, found } = scan(root);
  const ids = new Set(Object.keys(sources.entries));
  findProblems(found, ids).forEach((problems, i) => {
    if (problems.length > 0) return;
    const lim = found[i];
    const f = lim.fields as Record<string, unknown>;
    (sources.limitations[lim.entryId] ??= []).push({
      id: f.id as string,
      severity: f.severity as SourceLimitation['severity'],
      title: f.title as string,
      workaround: (f.workaround as string | undefined) ?? null,
      issue: (f.issue as number | undefined) ?? null,
      kind: lim.kind,
      file: lim.file,
      line: lim.test?.line ?? lim.line,
      test: lim.test?.name ?? null,
      span: lim.test?.span ?? null,
    });
  });
  return sources;
}

function scan(root: string): {
  sources: CodexSources;
  found: FoundLimitation[];
} {
  const key = resolve(root);
  const sources: CodexSources = {
    entries: {},
    apis: {},
    examples: {},
    limitations: {},
  };
  const found: FoundLimitation[] = [];
  for (const { src, pkg } of sourceRoots(key)) {
    walk(src, path => {
      if (SOURCE_EXT.test(path) && !path.endsWith('.d.ts')) {
        const file = relative(key, path).split(sep).join('/');
        readFile(path, file, pkg, sources, found);
      }
    });
  }
  const tests = readTests(key);
  sources.examples = tests.examples;
  found.push(...tests.found);
  return { sources, found };
}

const SEVERITIES = ['high', 'medium', 'low'];
const FIELDS = new Set(['id', 'severity', 'title', 'workaround', 'issue']);
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const nonEmpty = (v: unknown) => typeof v === 'string' && v.trim() !== '';

function fieldProblems(fields: unknown): string[] {
  if (typeof fields !== 'object' || fields === null || Array.isArray(fields)) {
    return ['must be a JSON object'];
  }
  const f = fields as Record<string, unknown>;
  const out = Object.keys(f)
    .filter(k => !FIELDS.has(k))
    .map(k => `unknown field "${k}"`);
  if (typeof f.id !== 'string' || !SLUG.test(f.id)) {
    out.push('id must be a lowercase slug');
  }
  if (!nonEmpty(f.title)) out.push('title must be a non-empty string');
  if (!SEVERITIES.includes(f.severity as string)) {
    out.push(
      `severity must be high, medium or low, got ${JSON.stringify(f.severity)}`
    );
  }
  if (f.workaround !== undefined && !nonEmpty(f.workaround)) {
    out.push('workaround must be a non-empty string');
  }
  if (
    f.issue !== undefined &&
    !(Number.isInteger(f.issue) && (f.issue as number) > 0)
  ) {
    out.push('issue must be a positive integer');
  }
  return out;
}

function findProblems(
  found: FoundLimitation[],
  entryIds: ReadonlySet<string>
): string[][] {
  const byId = new Map<string, number[]>();
  found.forEach((lim, i) => {
    const id = (lim.fields as { id?: unknown } | null)?.id;
    if (typeof id === 'string') byId.set(id, [...(byId.get(id) ?? []), i]);
  });
  return found.map((lim, i) => {
    const out: string[] = [];
    if (lim.kind === 'test') {
      if (lim.test === null) {
        out.push('must be followed by an it.fails or test.fails');
      } else if (lim.test.problem !== null) {
        out.push(lim.test.problem);
      }
    }
    if (lim.entryId !== '' && !entryIds.has(lim.entryId)) {
      out.push(`no @codex entry declares "${lim.entryId}"`);
    }
    if (lim.error !== null) {
      out.push(lim.error);
      return out;
    }
    out.push(...fieldProblems(lim.fields));
    const id = (lim.fields as { id?: unknown } | null)?.id;
    const copies = (typeof id === 'string' && byId.get(id)) || [];
    if (copies.length > 1) {
      const others = copies
        .filter(j => j !== i)
        .map(j => `${found[j].file}:${found[j].line}`);
      out.push(`duplicate id "${id}", also at ${others.join(', ')}`);
    }
    return out;
  });
}

/**
 * What `codex check` reports for each limitation: a marker not on `it.fails`
 * or `test.fails`, an entry id no `@codex` declares, a duplicate `id`, JSON
 * that does not parse, and a missing or malformed field.
 *
 * @param found - Every limitation as written.
 * @param entryIds - The ids `@codex` annotations declare.
 * @returns One issue per problem, in the order of `found`.
 */
/** @codexApi {"parent":"pithy.codex.reader","name":"checkLimitations","stability":"experimental","signature":"(found: FoundLimitation[], entryIds: ReadonlySet<string>) => LimitationIssue[]"} */
export function checkLimitations(
  found: FoundLimitation[],
  entryIds: ReadonlySet<string>
): LimitationIssue[] {
  return findProblems(found, entryIds).flatMap((problems, i) =>
    problems.map(message => ({
      file: found[i].file,
      line: found[i].line,
      entryId: found[i].entryId,
      message,
    }))
  );
}

/**
 * {@link checkLimitations} over every limitation under `root`.
 *
 * @param root - The repository root.
 * @returns The issues; empty when every limitation is valid.
 */
/** @codexApi {"parent":"pithy.codex.reader","name":"readLimitationIssues","stability":"experimental","signature":"(root: string) => LimitationIssue[]"} */
export function readLimitationIssues(root: string): LimitationIssue[] {
  const { sources, found } = scan(root);
  return checkLimitations(found, new Set(Object.keys(sources.entries)));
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

  const sources: CodexSources = {
    entries: {},
    apis: {},
    examples: {},
    limitations: {},
  };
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
  for (const [id, list] of Object.entries(all.limitations)) {
    const mine = list.filter(inScope);
    if (ids.has(id) && mine.length > 0) sources.limitations[id] = mine;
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
