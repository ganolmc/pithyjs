/**
 * @codex
 * {
 *   "id": "pithy.codex.env",
 *   "title": "Environment Configuration",
 *   "category": "feature"
 * }
 *
 * Loads environment variables for LLM API access.
 */
import { config } from 'dotenv';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '../../..');

// Load order: team defaults → .env → .env.local (later files win)
const files = [
  join(repoRoot, '.env.team'),
  join(repoRoot, '.env'),
  join(repoRoot, '.env.local'),
];

/**
 * Loads environment variables from .env files using dotenv.
 * @codexApi {"parent":"pithy.codex.env","name":"loadEnv","stability":"stable","signature":"() => void"}
 */
export function loadEnv() {
  for (const f of files) {
    try {
      config({ path: f, override: false });
    } catch {
      void 0;
    }
  }
}
