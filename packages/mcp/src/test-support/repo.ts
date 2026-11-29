import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildKnowledge, type Knowledge } from '../knowledge.js';

export const REPO_ROOT = fileURLToPath(
  new URL('../../../../', import.meta.url)
);
export const PACKAGE_DIR = fileURLToPath(new URL('../../', import.meta.url));

const cache = new Map<string, Promise<Knowledge>>();

/** This checkout's knowledge, built once per test file and scope. */
export function repoKnowledge(scope: 'public' | 'all' = 'public') {
  let k = cache.get(scope);
  if (!k) cache.set(scope, (k = buildKnowledge(REPO_ROOT, scope)));
  return k;
}

export const readRepoFile = (file: string) =>
  readFileSync(join(REPO_ROOT, file), 'utf8');
