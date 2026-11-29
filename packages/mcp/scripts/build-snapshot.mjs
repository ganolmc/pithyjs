// Writes dist/snapshot.json, the public-mode knowledge, from this checkout.
// Runs after tsc in `build`, so it uses the compiled buildKnowledge.
import { statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { buildKnowledge } from '../dist/knowledge.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const out = fileURLToPath(new URL('../dist/snapshot.json', import.meta.url));

const knowledge = await buildKnowledge(root, 'public');
writeFileSync(out, JSON.stringify(knowledge));
console.log(
  `snapshot: ${knowledge.entries.length} entries, ${knowledge.components.length} components, ${knowledge.tokens.names.length} tokens, ${Math.round(statSync(out).size / 1024)} KB`
);
