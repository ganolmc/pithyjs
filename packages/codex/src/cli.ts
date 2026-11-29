#!/usr/bin/env node
/**
 * @codex
 * {
 *   "id": "pithy.codex.cli",
 *   "title": "CLI Entry Point",
 *   "category": "feature"
 * }
 *
 * Main CLI dispatcher for codex commands. Provides an interactive readline
 * prompt to create new codex entries with id, title, category, tags, and
 * related fields, then writes the validated JSON to codex/.proposals/.
 */
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { join } from 'node:path';
import fs from 'node:fs/promises';
import { codexSchema } from './schema.js'; // NodeNext-friendly

const parseCSV = (s: string) =>
  s
    .split(',')
    .map(t => t.trim())
    .filter(Boolean);

const sanitizeId = (s: string) => s.trim().replace(/\s+/g, '-');
const isSafeId = (s: string) => /^[A-Za-z0-9._-]+$/.test(s);

async function main() {
  const rl = createInterface({ input, output });

  const idRaw = await rl.question('id: ');
  const id = sanitizeId(idRaw);
  if (!isSafeId(id)) {
    console.error(
      'Invalid id. Use letters, numbers, ".", "_" or "-". No spaces.'
    );
    rl.close();
    process.exit(1);
  }

  const title = (await rl.question('title: ')).trim();
  const category = (await rl.question('category: ')).trim();
  const tags = await rl.question('tags (comma separated): ');
  const updatedIn = (
    await rl.question('updated (ISO date, blank = now): ')
  ).trim();
  const updated = updatedIn || new Date().toISOString();
  const related = await rl.question('related (comma separated): ');

  rl.close();

  const data = {
    id,
    title,
    category,
    tags: parseCSV(tags),
    updated,
    related: parseCSV(related),
  };

  const entry = codexSchema.parse(data); // throws on invalid
  const outDir = join(process.cwd(), 'codex');
  const filePath = join(outDir, `${entry.id}.json`);

  try {
    // prevent accidental overwrite
    await fs.access(filePath);
    console.error(`Entry already exists: ${filePath}`);
    process.exit(1);
  } catch {
    // OK, file doesn't exist
  }

  await fs.writeFile(filePath, JSON.stringify(entry, null, 2));
  console.log(`✅ Wrote ${filePath}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
