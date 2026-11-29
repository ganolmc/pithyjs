#!/usr/bin/env node
/** @codex { "id": "pithy.skills-pack.cli", "title": "Skills Pack CLI", "category": "feature", "risk": "low" } */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  generateSkills,
  loadInputs,
  packageVersions,
  packSkills,
  releaseLine,
} from './generate.js';

const PACKAGE_DIR = fileURLToPath(new URL('../', import.meta.url));
const REPO_ROOT = join(PACKAGE_DIR, '..', '..');
const SKILLS_DIR = join(PACKAGE_DIR, 'skills');

/**
 * `generate` writes `skills/`; `check` exits 1 when `skills/` differs from a
 * regeneration; `zip` writes `dist/pithyjs-skills-<release line>.zip`.
 *
 * @param command - `generate`, `check` or `zip`.
 * @returns The process exit code.
 */
/** @codexApi {"parent":"pithy.skills-pack.cli","name":"run","stability":"experimental","signature":"(command: string | undefined) => number"} */
export function run(command: string | undefined): number {
  if (command === 'zip') {
    const versions = packageVersions(REPO_ROOT);
    const line = releaseLine(versions['@pithyjs/core'] ?? '');
    const out = join(PACKAGE_DIR, 'dist', `pithyjs-skills-${line}.zip`);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, packSkills(PACKAGE_DIR, versions));
    console.log(`skills-pack: wrote ${out}`);
    return 0;
  }
  if (command !== 'generate' && command !== 'check') {
    console.error('usage: cli.js generate | check | zip');
    return 2;
  }
  const skills = generateSkills(loadInputs(REPO_ROOT));
  const stale = skills.filter(s => {
    const file = join(SKILLS_DIR, s.path);
    return !existsSync(file) || readFileSync(file, 'utf8') !== s.content;
  });
  if (command === 'check') {
    for (const s of stale)
      console.error(`skills-pack: ${s.path} is out of date`);
    if (stale.length > 0) {
      console.error('Run `pnpm --filter @pithyjs/skills-pack generate`.');
      return 1;
    }
    console.log(`skills-pack: ${skills.length} skills up to date`);
    return 0;
  }
  for (const s of skills) {
    const file = join(SKILLS_DIR, s.path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, s.content);
  }
  console.log(
    `skills-pack: wrote ${skills.length} skills (${stale.length} changed)`
  );
  return 0;
}

// import.meta.url is the real path; argv[1] may go through a symlink.
if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === realpathSync(process.argv[1])
) {
  process.exitCode = run(process.argv[2]);
}
