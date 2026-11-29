import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Every chart symbol the package exports carries a `@codexApi`.
 *
 * `codex check` validates the entries that EXIST; it has no notion of coverage,
 * so it reports 0 errors whether an annotation is missing or was deleted. That
 * gap has now cost twice on one branch: eight annotations were silently removed
 * by a docblock refactor that replaced comments by line range and took the
 * trailing `@codexApi` line with them, and four new public exports shipped
 * without one while every sibling had it.
 *
 * Scoped to `atoms/data` rather than the whole package, because that is where
 * the gap was found and widening it would fail on pre-existing debt in one
 * commit — a gate that has to be disabled to land anything is not a gate.
 */

const ROOT = path.resolve(__dirname, '..');
const CHARTS = path.join(ROOT, 'src/atoms/data');

/** Every `name` a `@codexApi` in `dir` declares. */
function annotatedIn(dir: string): Set<string> {
  const names = new Set<string>();
  for (const file of walk(dir)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(/@codexApi \{[^}]*"name":"([^"]+)"/g)) {
      names.add(m[1]!);
    }
  }
  return names;
}

/** Every symbol `dir` exports by name. */
function exportedIn(dir: string): Set<string> {
  const names = new Set<string>();
  for (const file of walk(dir)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(
      /^export (?:function|const|interface|type|class) (\w+)/gm
    )) {
      names.add(m[1]!);
    }
  }
  return names;
}

function* walk(dir: string): Generator<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.name.endsWith('.ts')) yield full;
  }
}

/** Every symbol re-exported from the package barrel. */
function barrelExports(): Set<string> {
  const text = fs.readFileSync(path.join(ROOT, 'src/index.ts'), 'utf8');
  const names = new Set<string>();
  for (const block of text.matchAll(/export \{([^}]*)\} from/gs)) {
    for (const raw of block[1]!.split(',')) {
      const name = raw
        .trim()
        .replace(/^type /, '')
        .trim();
      if (name) names.add(name);
    }
  }
  return names;
}

describe('@codexApi coverage for the chart primitives', () => {
  it('annotates every chart symbol the package exports', () => {
    const missing = [...exportedIn(CHARTS)]
      .filter(name => barrelExports().has(name))
      .filter(name => !annotatedIn(CHARTS).has(name))
      .sort();

    expect(
      missing,
      `public with no @codexApi: ${missing.join(', ')}. ` +
        `codex check does NOT catch this — it validates entries that exist, ` +
        `never coverage.`
    ).toEqual([]);
  });

  it('finds the annotations at all — the regex still matches the format', () => {
    // Without this the test above passes vacuously the day the annotation
    // format changes, reporting full coverage of nothing.
    const annotated = annotatedIn(CHARTS);
    expect(annotated.size).toBeGreaterThan(40);
    expect(annotated.has('donutGeometry')).toBe(true);
    expect(annotated.has('pointSeriesGeometry')).toBe(true);
  });
});
