#!/usr/bin/env node
/**
 * @codex
 * {
 *   "id": "pithy.codex.review",
 *   "title": "Entry Reviewer",
 *   "category": "feature"
 * }
 *
 * Generates review.md from pending codex entries using LLM.
 */
import fs from 'node:fs/promises';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { ApiSig, type CodexEntry } from './schema.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

async function loadIndex(root: string) {
  try {
    const raw = await fs.readFile(join(root, 'codex.index.json'), 'utf8');
    const j = JSON.parse(raw);
    return (j.byId || {}) as Record<string, CodexEntry>;
  } catch {
    return {};
  }
}

async function main() {
  const root = process.argv.includes('--root')
    ? process.argv[process.argv.indexOf('--root') + 1]
    : join(__dirname, '../../..');

  const proposalsDir = join(root, 'codex', '.proposals');
  const files = await fs.readdir(proposalsDir).catch(() => []);
  const items = files.filter(f => f.endsWith('.json'));

  // Load existing index to determine change status
  const indexById = await loadIndex(root);

  let md = `# Codex Proposals Review\n\n`;
  md += `Edit this file: mark accepted items with \`[x]\` then run \`pnpm -w --filter @pithyjs/codex apply\`.\n\n`;

  if (items.length === 0) {
    md += `*No proposals found. All components are up to date.*\n\n`;
  } else {
    md += `## Summary\n\n`;
    md += `Found **${items.length}** items requiring review:\n\n`;

    // Categorize proposals
    const newItems: string[] = [];
    const changedItems: string[] = [];

    for (const f of items) {
      const p = join(proposalsDir, f);
      const json = JSON.parse(await fs.readFile(p, 'utf8'));
      const existing = indexById[json.id];

      if (!existing) {
        newItems.push(json.id);
      } else {
        changedItems.push(json.id);
      }
    }

    if (newItems.length > 0) {
      md += `- **${newItems.length} NEW** components: ${newItems.join(', ')}\n`;
    }
    if (changedItems.length > 0) {
      md += `- **${changedItems.length} CHANGED** components: ${changedItems.join(', ')}\n`;
    }

    md += `\n---\n\n`;
    md += `## Proposals\n\n`;

    for (const f of items) {
      const p = join(proposalsDir, f);
      const json = JSON.parse(await fs.readFile(p, 'utf8'));
      const existing = indexById[json.id];
      const status = existing ? 'CHANGED' : 'NEW';
      const statusEmoji = status === 'NEW' ? '🆕' : '🔄';

      md += `- [ ] ${statusEmoji} **${json.id}** — *${json.title || '(no title)'}* (${status})\n`;
      md += `  - category: \`${json.category}\`\n`;
      md += `  - tags: \`${(json.tags || []).join(', ')}\`\n`;
      md += `  - related: \`${(json.related || []).join(', ')}\`\n`;

      if (json.apis && json.apis.length > 0) {
        md += `  - apis: \`${json.apis.map((api: z.infer<typeof ApiSig>) => api.name).join(', ')}\`\n`;
      }

      if (json.meta?.hash) {
        md += `  - hash: \`${json.meta.hash.substring(0, 8)}...\`\n`;
      }

      md += `  - file: \`${relative(root, p)}\`\n\n`;
      md += '```json\n' + JSON.stringify(json, null, 2) + '\n```\n\n';
    }
  }

  await fs.mkdir(proposalsDir, { recursive: true });
  const reviewPath = join(proposalsDir, 'review.md');
  await fs.writeFile(reviewPath, md);
  console.log(`Review file: ${relative(root, reviewPath)}`);
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
