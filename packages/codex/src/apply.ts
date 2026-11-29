#!/usr/bin/env node
/**
 * @codex
 * {
 *   "id": "pithy.codex.apply",
 *   "title": "Entry Applier",
 *   "category": "feature"
 * }
 *
 * Applies reviewed codex entries to the knowledge base. Reads review.md for
 * [x]-marked approvals, validates each proposal against the Zod schema, and
 * copies approved JSON entries from .proposals/ into the codex/ directory.
 */
import fs from 'node:fs/promises';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { codexSchema } from './schema.js';
import { execa } from 'execa';

const __dirname = dirname(fileURLToPath(import.meta.url));

async function main() {
  const root = process.argv.includes('--root')
    ? process.argv[process.argv.indexOf('--root') + 1]
    : join(__dirname, '../../..');

  const proposalsDir = join(root, 'codex', '.proposals');
  const reviewPath = join(proposalsDir, 'review.md');
  const review = await fs.readFile(reviewPath, 'utf8').catch(() => '');

  const APPROVED_RE = /^\s*-\s*\[(x|X)\]\s*.*?\*\*([^*]+)\*\*/gmu;

  const matches = Array.from(review.matchAll(APPROVED_RE));
  console.log(`[DEBUG] Found ${matches.length} regex matches`);
  if (matches.length > 0) {
    console.log(`[DEBUG] First match: '${matches[0][2].trim()}'`);
  }

  const approvedIds = matches.map(m => m[2].trim());
  if (approvedIds.length === 0) {
    console.log(
      'No approved proposals found. Edit codex/.proposals/review.md and mark with [x].'
    );
    return;
  }

  const outDir = join(root, 'codex');
  await fs.mkdir(outDir, { recursive: true });

  for (const id of approvedIds) {
    const file = join(proposalsDir, `${id}.json`);
    const raw = await fs.readFile(file, 'utf8');
    const json = JSON.parse(raw);
    json.updated = new Date().toISOString();

    // Preserve hash metadata for future change detection
    if (json.meta?.hash) {
      if (process.env.NODE_ENV === 'development') {
        console.log(
          `[Codex] Preserving hash for ${id}: ${json.meta.hash.substring(0, 8)}...`
        );
      }
    }

    const parsed = codexSchema.safeParse(json);
    if (!parsed.success) {
      console.error(
        `❌ Invalid entry ${id}:`,
        parsed.error.issues.map(i => i.message).join('; ')
      );
      continue;
    }

    const dest = join(outDir, `${id}.json`);
    try {
      await fs.access(dest);
      console.log(`↷ Updating ${basename(dest)}`);
    } catch {
      console.log(`+ Creating ${basename(dest)}`);
    }
    await fs.writeFile(dest, JSON.stringify(parsed.data, null, 2));
    console.log(`✅ Wrote ${basename(dest)}`);
  }

  // Rebuild index via the package script
  try {
    await execa('pnpm', ['-w', '--filter', '@pithyjs/codex', 'index'], {
      stdio: 'inherit',
    });
  } catch {
    console.log(
      'Run `pnpm -w --filter @pithyjs/codex index` manually if needed.'
    );
  }
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
