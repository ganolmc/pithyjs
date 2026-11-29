/**
 * @codex
 * {
 *   "id": "pithy.codex.indexer",
 *   "title": "Index Generator",
 *   "category": "feature"
 * }
 *
 * Regenerates codex index files from entries.
 */
import fs from 'node:fs/promises';
import { watch as fsWatch } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { codexSchema, type CodexEntry } from './schema.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '../../..');
const codexDir = join(repoRoot, 'codex');
const indexPath = join(repoRoot, 'codex.index.json');

type IndexedEntry = CodexEntry & { path: string };
interface IndexPayload {
  updatedAt: string;
  count: number;
  entries: IndexedEntry[];
  byId: Record<string, IndexedEntry>;
}

async function ensureDir(dir: string): Promise<void> {
  try {
    await fs.mkdir(dir, { recursive: true });
  } catch {
    // ignore
  }
}

async function getJsonFiles(dir: string): Promise<string[]> {
  const dirents = await fs
    .readdir(dir, { withFileTypes: true })
    .catch(() => []);
  const files: string[] = [];
  for (const dirent of dirents) {
    const res = join(dir, dirent.name);
    if (dirent.isDirectory()) {
      // Skip proposals directory — only index applied entries
      if (dirent.name === '.proposals') continue;
      files.push(...(await getJsonFiles(res)));
    } else if (dirent.isFile() && res.endsWith('.json')) {
      files.push(res);
    }
  }
  return files;
}

async function buildIndex(): Promise<void> {
  await ensureDir(codexDir);
  const files = await getJsonFiles(codexDir);
  const entries: IndexedEntry[] = [];

  for (const file of files) {
    try {
      const raw = await fs.readFile(file, 'utf8');
      const data = JSON.parse(raw);
      const parsed = codexSchema.safeParse(data);
      if (!parsed.success) {
        const issues = parsed.error.issues.map(i => i.message).join('; ');
        console.warn(`Skipping ${file}: schema errors: ${issues}`);
        continue;
      }
      entries.push({ ...parsed.data, path: relative(repoRoot, file) });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`Skipping ${file}: ${msg}`);
    }
  }

  // deterministic sort
  entries.sort(
    (a, b) =>
      (a.category || '').localeCompare(b.category || '') ||
      (a.title || '').localeCompare(b.title || '') ||
      a.id.localeCompare(b.id)
  );

  // quick lookup map
  const byId: Record<string, IndexedEntry> = Object.fromEntries(
    entries.map(e => [e.id, e])
  );

  const payload: IndexPayload = {
    updatedAt: new Date().toISOString(),
    count: entries.length,
    entries,
    byId,
  };

  const tmp = `${indexPath}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(payload, null, 2));
  await fs.rename(tmp, indexPath);
  console.log(`Wrote ${indexPath} (${entries.length} entries)`);
}

function watch(): void {
  let timer: NodeJS.Timeout | null = null;

  const debouncedBuild = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      buildIndex().catch(console.error);
    }, 100);
  };

  fsWatch(codexDir, { recursive: false }, debouncedBuild);
  // fs.watch won’t see new subdirs on some platforms — periodic rescan is a cheap fix
  setInterval(debouncedBuild, 2000);

  void buildIndex().catch(console.error);
}

if (process.argv.includes('--watch')) {
  watch();
} else {
  buildIndex().catch(err => {
    console.error(err);
    process.exit(1);
  });
}
