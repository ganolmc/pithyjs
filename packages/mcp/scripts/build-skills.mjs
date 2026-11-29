// Writes dist/skills (or the directory given): the committed agent skills and
// pithyjs-skills.json, the same bytes the skills-pack zip holds.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { packageVersions, skillFiles } from '@pithyjs/skills-pack/generate';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const out = process.argv[2]
  ? resolve(process.argv[2])
  : fileURLToPath(new URL('../dist/skills/', import.meta.url));

rmSync(out, { recursive: true, force: true });
const files = skillFiles(
  join(root, 'packages', 'skills-pack'),
  packageVersions(root)
);
for (const f of files) {
  const file = join(out, f.path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, f.data);
}
console.log(`skills: ${files.length} files in ${out}`);
