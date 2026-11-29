/** @codex
{
  "id": "pithy.ui-kit.copy-scss",
  "title": "ui-kit SCSS Build Copy",
  "category": "runtime"
}
*/

/**
 * Copy every .scss file from src/ into dist/ preserving directory structure.
 *
 * ui-kit ships its SCSS as source (consumers compile it): the `./styles`,
 * `./shared/tokens` and `./shared/feedback-tone` exports resolve into dist/. tsc does not copy non-TS
 * assets, so this runs after `tsc`.
 */
import { readdir, mkdir, copyFile } from 'node:fs/promises';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(pkgRoot, 'src');
const distDir = join(pkgRoot, 'dist');

async function* walkScss(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) yield* walkScss(full);
    else if (entry.isFile() && entry.name.endsWith('.scss')) yield full;
  }
}

let count = 0;
for await (const file of walkScss(srcDir)) {
  const dest = join(distDir, relative(srcDir, file));
  await mkdir(dirname(dest), { recursive: true });
  await copyFile(file, dest);
  count++;
}
console.log(`[ui-kit] copied ${count} .scss file(s) to dist/`);
