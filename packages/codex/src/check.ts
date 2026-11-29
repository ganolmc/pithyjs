#!/usr/bin/env node
/**
 * @codex
 * {
 *   "id": "pithy.codex.check",
 *   "title": "Integrity Checker",
 *   "category": "feature"
 * }
 *
 * Validates codex entries against source annotations. Walks all JSON files in
 * codex/, validates each against the Zod schema, checks for duplicate IDs,
 * verifies ISO date formats, and reports errors/warnings.
 */
import fs from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { codexSchema, type CodexEntry } from './schema.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '../../..');
const codexDir = join(repoRoot, 'codex');

type CheckIssue = { type: 'error' | 'warn'; file: string; msg: string };

async function getJsonFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  try {
    const dirents = await fs.readdir(dir, { withFileTypes: true });
    for (const d of dirents) {
      const p = join(dir, d.name);
      // Skip .proposals directory to avoid duplicate ID errors
      if (d.isDirectory() && d.name !== '.proposals') {
        out.push(...(await getJsonFiles(p)));
      } else if (d.isFile() && p.endsWith('.json')) {
        out.push(p);
      }
    }
  } catch {
    // no codex dir yet
  }
  return out;
}

function isIsoDate(s: string): boolean {
  // Zod .datetime() already checks, but we double-check for clarity
  const d = new Date(s);
  return !Number.isNaN(d.valueOf()) && /^\d{4}-\d{2}-\d{2}T/.test(s);
}

async function main(): Promise<void> {
  const files = await getJsonFiles(codexDir);
  const issues: CheckIssue[] = [];
  const entriesById = new Map<string, { file: string; entry: CodexEntry }>();

  for (const file of files) {
    try {
      const raw = await fs.readFile(file, 'utf8');
      const json = JSON.parse(raw);
      const parsed = codexSchema.safeParse(json);

      if (!parsed.success) {
        issues.push({
          type: 'error',
          file,
          msg:
            'Schema validation failed: ' +
            parsed.error.issues.map(i => i.message).join('; '),
        });
        continue;
      }

      const e = parsed.data;

      // Duplicate ID check
      if (entriesById.has(e.id)) {
        const prev = entriesById.get(e.id)!;
        issues.push({
          type: 'error',
          file,
          msg: `Duplicate id "${e.id}" also used in ${prev.file}`,
        });
      } else {
        entriesById.set(e.id, { file, entry: e });
      }

      // ISO date sanity (redundant but explicit)
      if (!isIsoDate(e.updated)) {
        issues.push({
          type: 'error',
          file,
          msg: `updated is not a valid ISO date: "${e.updated}"`,
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      issues.push({ type: 'error', file, msg: `Read/parse failed: ${msg}` });
    }
  }

  // Related reference checks (warn if dangling)
  for (const { file, entry } of entriesById.values()) {
    for (const rel of entry.related ?? []) {
      if (!entriesById.has(rel)) {
        issues.push({
          type: 'warn',
          file,
          msg: `related references missing id "${rel}"`,
        });
      }
    }
  }

  // Output
  const errors = issues.filter(i => i.type === 'error');
  const warns = issues.filter(i => i.type === 'warn');

  for (const i of issues) {
    const tag = i.type === 'error' ? '❌' : '⚠️';
    console.log(`${tag} ${i.type.toUpperCase()} in ${i.file}: ${i.msg}`);
  }

  console.log(
    `\nCodex check complete: ${entriesById.size} entries, ${errors.length} error(s), ${warns.length} warning(s).`
  );

  if (errors.length > 0) process.exit(1);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
